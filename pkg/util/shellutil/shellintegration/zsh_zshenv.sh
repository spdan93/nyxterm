# Store the initial ZDOTDIR value
NYXTERM_ZDOTDIR="$ZDOTDIR"

# Source the original zshenv
[ -f ~/.zshenv ] && source ~/.zshenv

# Detect if ZDOTDIR has changed
if [ "$ZDOTDIR" != "$NYXTERM_ZDOTDIR" ]; then
  # If changed, manually source your custom zshrc from the original NYXTERM_ZDOTDIR
  [ -f "$NYXTERM_ZDOTDIR/.zshrc" ] && source "$NYXTERM_ZDOTDIR/.zshrc"
fi