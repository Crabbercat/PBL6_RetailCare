# Exports each "KEY: value" line of a flat config.yml unless KEY is already set in the environment.
# Sourced by both the bash and the zsh scripts, so it only uses syntax common to the two shells.
# Usage: . scripts/lib/load-config.sh && load_config path/to/config.yml
load_config() {
  local file="$1" line key value
  [ -f "$file" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    line="${line#"${line%%[![:space:]]*}"}"
    case "$line" in
      '' | '#'*) continue ;;
      *:*) ;;
      *) echo "[config] skipping line without ':' in $file: $line" >&2; continue ;;
    esac
    key="${line%%:*}"
    key="${key%"${key##*[![:space:]]}"}"
    value="${line#*:}"
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"
    case "$key" in
      '' | *[!A-Z0-9_]*) echo "[config] skipping invalid key in $file: $key" >&2; continue ;;
    esac
    [ -n "$(printenv "$key")" ] || export "$key=$value"
  done < "$file"
}
