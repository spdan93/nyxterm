# We source this file with -NoExit -File
$env:PATH = {{.WSHBINDIR_PWSH}} + "{{.PATHSEP}}" + $env:PATH

# Source dynamic script from wsh token
$nyxterm_swaptoken_output = wsh token $env:NYXTERM_SWAPTOKEN pwsh 2>$null | Out-String
if ($nyxterm_swaptoken_output -and $nyxterm_swaptoken_output -ne "") {
    Invoke-Expression $nyxterm_swaptoken_output
}
Remove-Variable -Name nyxterm_swaptoken_output
Remove-Item Env:NYXTERM_SWAPTOKEN

# Load NyxTerm completions
wsh completion powershell | Out-String | Invoke-Expression

if ($PSVersionTable.PSVersion.Major -lt 7) {
    return  # skip OSC setup entirely
}

if ($PSStyle.FileInfo.Directory -eq "`e[44;1m") {
    $PSStyle.FileInfo.Directory = "`e[34;1m"
}

$Global:_NYXTERM_SI_FIRSTPROMPT = $true

# shell integration
function Global:_nyxterm_si_blocked {
    # Check if we're in tmux or screen
    return ($env:TMUX -or $env:STY -or $env:TERM -like "tmux*" -or $env:TERM -like "screen*")
}

function Global:_nyxterm_si_osc7 {
    if (_nyxterm_si_blocked) { return }
    
    # Percent-encode the raw path as-is (handles UNC, drive letters, etc.)
    $encoded_pwd = [System.Uri]::EscapeDataString($PWD.Path)
    
    # OSC 7 - current directory
    Write-Host -NoNewline "`e]7;file://localhost/$encoded_pwd`a"
}

function Global:_nyxterm_si_prompt {
    if (_nyxterm_si_blocked) { return }
    
    if ($Global:_NYXTERM_SI_FIRSTPROMPT) {
		# not sending uname
		       $shellversion = $PSVersionTable.PSVersion.ToString()
		       Write-Host -NoNewline "`e]16162;M;{`"shell`":`"pwsh`",`"shellversion`":`"$shellversion`",`"integration`":false}`a"
        $Global:_NYXTERM_SI_FIRSTPROMPT = $false
    }
    
    _nyxterm_si_osc7
}

# Add the OSC 7 call to the prompt function
if (Test-Path Function:\prompt) {
    $global:_nyxterm_original_prompt = $function:prompt
    function Global:prompt {
        _nyxterm_si_prompt
        & $global:_nyxterm_original_prompt
    }
} else {
    function Global:prompt {
        _nyxterm_si_prompt
        "PS $($executionContext.SessionState.Path.CurrentLocation)$('>' * ($nestedPromptLevel + 1)) "
    }
}