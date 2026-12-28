umask 077
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
export LC_ALL=C GIT_TERMINAL_PROMPT=0
export GIT_AUTHOR_NAME="NyxTerm Office" GIT_AUTHOR_EMAIL=office@nyxterm.invalid GIT_AUTHOR_DATE="1700000000 +0000"
export GIT_COMMITTER_NAME="NyxTerm Office" GIT_COMMITTER_EMAIL=office@nyxterm.invalid GIT_COMMITTER_DATE="1700000000 +0000"
BASE=${HOME:?}/.nyxterm-office
WORK=

version=$(command git version 2>/dev/null) || exit 42
version=${version#git version }
major=${version%%.*}
minor=${version#*.}
minor=${minor%%.*}
if [ "$major" -lt 2 ] || { [ "$major" -eq 2 ] && [ "$minor" -lt 26 ]; }; then
    exit 47
fi

# the hooks of the user are for what the user does
git() {
    command git -c core.hooksPath=/dev/null -c core.quotePath=false "$@"
}

# Sets TOP and REL, and points Git to the project. Without Git in the project, its history is kept outside of it.
find_project() {
    case $DIR in
        "~") DIR=$HOME ;;
        "~/"*) DIR=$HOME/${DIR#"~/"} ;;
    esac
    cd -- "$DIR" 2>/dev/null || exit 41
    here=$(pwd -P)
    home=$(cd "$HOME" && pwd -P)
    if [ "$here" = "$home" ] || [ "$here" = / ]; then
        exit 46
    fi
    TOP=$(git rev-parse --show-toplevel 2>/dev/null)
    if [ -n "$TOP" ] && [ "$TOP" != "$home" ] && { [ "$TOP" = "$here" ] || ! git check-ignore -q .; }; then
        REL=${here#"$TOP"}
        REL=${REL#/}
        cd "$TOP" || exit 41
        REPO=$(cd "$(git rev-parse --git-common-dir)" && pwd -P)
        # a worktree of the user has its own branch and index
        OWN=$(cd "$(git rev-parse --git-dir)" && pwd -P)
    else
        TOP=$here
        REL=
        REPO=$BASE/git/$(printf %s "$TOP" | cksum | tr ' ' -)
        OWN=$REPO
        if [ ! -d "$REPO" ]; then
            mkdir -p "$BASE/git" && git init -q --bare "$REPO" && git --git-dir="$REPO" config core.bare false || exit 1
        fi
    fi
    WORK=$(mktemp -d) || exit 1
    trap 'rm -rf "${WORK:?}"' EXIT
}

own_git() {
    git --git-dir="$OWN" --work-tree="$TOP" "$@"
}

# Lets the files with passwords through, and not their examples. It has to agree with officeguard.IsEnvFile.
only_env() {
    grep -iE '(^|/)(\.env(\.[a-z0-9_.-]+)?|[a-z0-9_-]+\.env|\.envrc|\.dev\.vars)$' |
        grep -viE '(^|[/._-])(example|sample|template|dist|defaults?|schema)([._-][^/]*)?$'
}

list_files() {
    find . \( -name .git -o -name node_modules -o -name .venv -o -name __pycache__ -o -name .gradle \) -prune -o -type f "$@" -print 2>/dev/null |
        sed 's,^\./,,'
}

list_env() {
    list_files -size -512 | only_env | head -n 60
}

list_large() {
    own_git ls-files --others --exclude-standard >"$WORK/others"
    list_files -size +"$((MAXSIZE / 512))" | grep -Fx -f - "$WORK/others" >"$WORK/large" 2>/dev/null
}

encode() {
    base64 | tr -d '\n'
}

describe() {
    printf 'TOP %s\nREL %s\n' "$TOP" "$REL"
    list_env | while IFS= read -r file; do
        printf 'ENV %s %s\n' "$(printf %s "$file" | encode)" "$(encode <"$file")"
    done
}

# Sets TREE to the files of TOP as they are now, without a trace in the user's index.
take_picture() {
    [ -z "$(own_git ls-files --unmerged | head -n 1)" ] || exit 43
    [ ! -f "$OWN/index" ] || cp "$OWN/index" "$WORK/index"
    export GIT_INDEX_FILE="$WORK/index"
    printf ':(top)\n' >"$WORK/specs"
    set --
    for name in $SKIP; do
        set -- "$@" ":(top,glob)**/$name" ":(top,glob)**/$name/**"
    done
    own_git ls-files -- "$@" | sed 's,^,/,; s,$,/,' >"$WORK/kept"
    for name in $SKIP; do
        if ! grep -qF "/$name/" "$WORK/kept"; then
            printf ':(top,exclude,glob)**/%s\n:(top,exclude,glob)**/%s/**\n' "$name" "$name" >>"$WORK/specs"
        fi
    done
    list_large
    # the last ones are folders of other repositories, which Git would take as one entry
    { cat "$WORK/large"; only_env <"$WORK/others"; grep '/$' "$WORK/others" | sed 's,/$,,'; } |
        sed 's/^/:(top,exclude,literal)/' >>"$WORK/specs"
    own_git add -A --pathspec-from-file="$WORK/specs" >&2 || exit 1
    if [ -d .office ]; then
        # it can be out of Git, and still belongs to the project
        own_git add -A -f -- .office >&2 || exit 1
    fi
    TREE=$(own_git write-tree) || exit 1
    unset GIT_INDEX_FILE
}

send_bundle() {
    own_git bundle create - "$@" 2>"$WORK/err" || {
        cat "$WORK/err" >&2
        exit 1
    }
}

send_picture() {
    take_picture
    HEAD=$(own_git rev-parse --verify --quiet 'HEAD^{commit}')
    if [ "$(own_git rev-parse --is-shallow-repository)" = true ]; then
        HEAD=
    fi
    if [ -n "$HEAD" ] && [ "$(own_git rev-parse "$HEAD^{tree}")" = "$TREE" ]; then
        PIC=$HEAD
    elif [ -n "$HEAD" ]; then
        PIC=$(own_git commit-tree "$TREE" -p "$HEAD" -m "The project as it was when the office started") || exit 1
    else
        PIC=$(own_git commit-tree "$TREE" -m "The project as it was when the office started") || exit 1
    fi
    own_git update-ref refs/nyxterm/picture "$PIC" || exit 1
    describe
    printf 'HEAD %s\nPIC %s\n' "$HEAD" "$PIC"
    printf 'BRANCH %s\n' "$(own_git symbolic-ref --short -q HEAD)"
    printf 'REMOTE %s\n' "$(own_git remote get-url --push origin 2>/dev/null)"
    head -n 30 "$WORK/large" | while IFS= read -r file; do
        printf 'LARGE %s\n' "$(printf %s "$file" | encode)"
    done
    printf '=====\n'
    if [ -n "$KNOWN" ] && own_git cat-file -e "$KNOWN^{commit}" 2>/dev/null; then
        if own_git merge-base --is-ancestor "$PIC" "$KNOWN"; then
            return
        fi
        send_bundle refs/nyxterm/picture --not "$KNOWN"
        return
    fi
    send_bundle refs/nyxterm/picture
}

take_changes() {
    cat >"$WORK/patch"
    take_picture
    [ "$TREE" = "$EXPECT" ] || exit 44
    own_git apply --whitespace=nowarn "$WORK/patch" >&2 || exit 45
}

# The user's choice to keep the .office folder out of Git counts on the server too.
set_local() {
    file=$REPO/info/exclude
    mkdir -p "$REPO/info"
    touch "$file"
    grep -vxF -e "$NOTE" -e "$LINE" "$file" >"$WORK/exclude"
    if [ "$LOCAL" = 1 ]; then
        printf '%s\n%s\n' "$NOTE" "$LINE" >>"$WORK/exclude"
    fi
    cat "$WORK/exclude" >"$file"
}

sum_file() {
    { sha256sum "$1" 2>/dev/null || shasum -a 256 "$1"; } | cut -d ' ' -f 1
}

# Writes or deletes one file that is too large for Git, unless the user changed it.
take_large() {
    now=
    if [ -e "$FILE" ]; then
        now=$(sum_file "$FILE")
    fi
    if [ "$now" = "$SUM" ]; then
        return
    fi
    [ "$now" = "$EXPECT" ] || exit 44
    if [ -z "$SUM" ]; then
        rm -f "$TOP/${FILE:?}"
        return
    fi
    mkdir -p "$(dirname "$FILE")" && cat >"$FILE.part" && [ "$(sum_file "$FILE.part")" = "$SUM" ] && mv -f "$FILE.part" "$FILE" || exit 45
}

# Sets COPYDIR, which is always a folder inside of the ones that the office made.
find_copy() {
    case $COPY in
        "" | .* | */*) exit 1 ;;
    esac
    COPYDIR=$BASE/copies/$COPY
}

drop_copy() {
    find_copy
    git --git-dir="$REPO" worktree remove -f -f "$COPYDIR" 2>/dev/null || rm -rf "${BASE:?}/copies/${COPY:?}"
    git --git-dir="$REPO" worktree prune
    git --git-dir="$REPO" update-ref -d "$REF"
}

take_copy() {
    find_copy
    cat >"$WORK/bundle"
    own_git fetch -q --no-tags "$WORK/bundle" "+$REF:$REF" >&2 || exit 1
    list_large
    if [ -e "$COPYDIR/.git" ] && git -C "$COPYDIR" checkout -q -f --detach "$COMMIT" >&2; then
        set -f
        set --
        for name in $SKIP; do
            set -- "$@" -e "$name"
        done
        set +f
        while IFS= read -r file; do
            set -- "$@" -e "/$file"
        done <"$WORK/large"
        git -C "$COPYDIR" clean -fdq "$@" >&2
    else
        rm -rf "${BASE:?}/copies/${COPY:?}"
        mkdir -p "$BASE/copies"
        git --git-dir="$REPO" worktree prune
        git --git-dir="$REPO" worktree add -q -f --detach "$COPYDIR" "$COMMIT" >&2 || exit 1
    fi
    while IFS= read -r file; do
        if [ ! -e "$COPYDIR/$file" ]; then
            mkdir -p "$(dirname "$COPYDIR/$file")" && cp "$file" "$COPYDIR/$file"
        fi
    done <"$WORK/large"
    git -C "$COPYDIR" ls-files --stage | sed -n 's/^160000 [0-9a-f]* [0-9]	//p' | while IFS= read -r file; do
        if [ -d "$file" ] && [ -z "$(ls -A "$COPYDIR/$file" 2>/dev/null)" ]; then
            mkdir -p "$COPYDIR/$file"
            for item in "$file"/* "$file"/.[!.]*; do
                # its Git would point to the wrong place
                [ "$item" = "$file/.git" ] || [ ! -e "$item" ] || cp -R "$item" "$COPYDIR/$file/"
            done
        fi
    done
}

run_command() {
    find_copy
    list_env | while IFS= read -r file; do
        # the project keeps the ones that are in Git
        if [ -d "$(dirname "$COPYDIR/$file")" ] && [ -z "$(git -C "$COPYDIR" ls-files -- "$file")" ]; then
            cp -f "$file" "$COPYDIR/$file"
        fi
    done
    mkdir -p "$COPYDIR/$SUB" && cd "$COPYDIR/$SUB" || exit 1
    unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_AUTHOR_DATE GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL GIT_COMMITTER_DATE LC_ALL
    umask 022
    export CI=1 TERM=dumb
    printf '=====\n'
    exec 3<&0
    if command -v setsid >/dev/null 2>&1; then
        setsid "${SHELL:-sh}" -lic "$CMD" </dev/null 2>&1 3<&- &
    else
        set -m
        "${SHELL:-sh}" -lic "$CMD" </dev/null 2>&1 3<&- &
        set +m
    fi
    pid=$!
    # the input closes when the office stops the command, or when the connection is lost
    {
        trap - EXIT
        cat <&3
        kill -TERM "-$pid"
        sleep 3
        kill -KILL "-$pid"
    } >/dev/null 2>&1 &
    watcher=$!
    exec 3<&-
    wait "$pid"
    code=$?
    kill -TERM "-$pid" 2>/dev/null
    kill "$watcher" 2>/dev/null
    exit "$code"
}

# Sends what a command changed in the copy, such as a list of packages.
send_copy() {
    find_copy
    cd "$COPYDIR" || exit 1
    TOP=$(pwd -P)
    OWN=$(git rev-parse --absolute-git-dir)
    take_picture
    printf 'TREE %s\n=====\n' "$TREE"
    if [ "$TREE" = "$(own_git rev-parse "HEAD^{tree}")" ]; then
        return
    fi
    commit=$(own_git commit-tree "$TREE" -p HEAD -m "What a command changed") || exit 1
    own_git update-ref "$REF" "$commit" || exit 1
    send_bundle "$REF" --not HEAD
}

take_env() {
    folder=$(cd "$(dirname "$FILE")" 2>/dev/null && pwd -P) || exit 45
    case $folder/ in
        "$TOP"/*) ;;
        *) exit 45 ;;
    esac
    target=$folder/$(basename "$FILE")
    if [ -L "$target" ] || [ -d "$target" ]; then
        exit 45
    fi
    cat >"$WORK/env" && cat "$WORK/env" >"$target"
}
