# shellcheck shell=bash
# Sourced by backup.sh / restore.sh (DECISIONS #49): libpq connection details travel only
# through PG* environment variables and a private temporary PGPASSFILE, never on argv.
#
# Direct mode: DATABASE_URL (postgresql://user:password@host[:port]/db[?sslmode=...])
#              or PGHOST (+ PGPORT/PGUSER/PGDATABASE, PGPASSFILE or PGPASSWORD).
# Docker mode: neither set -> tools run inside POSTGRES_CONTAINER via docker exec.

tpn_direct_mode() { [[ -n "${DATABASE_URL:-}" || -n "${PGHOST:-}" ]]; }

tpn_urldecode() { local s=${1//%/\\x}; printf '%b' "$s"; }

tpn_pgpass_escape() { local s=${1//\\/\\\\}; printf '%s' "${s//:/\\:}"; }

TPN_PGPASSFILE=
tpn_cleanup_pgenv() { [[ -z "$TPN_PGPASSFILE" ]] || rm -f -- "$TPN_PGPASSFILE"; }

# Converts DATABASE_URL into PG* variables, then unsets it so child processes never see it.
tpn_prepare_pgenv() {
  [[ -n "${DATABASE_URL:-}" ]] || return 0
  local re='^postgres(ql)?://([^:@/?#]+)(:([^@/?#]*))?@([^:/?#]+)(:([0-9]+))?/([^?#]+)(\?([^#]*))?$'
  if [[ ! "$DATABASE_URL" =~ $re ]]; then
    echo "DATABASE_URL must look like postgresql://user:password@host[:port]/database" >&2
    return 1
  fi
  local user=${BASH_REMATCH[2]} password=${BASH_REMATCH[4]} host=${BASH_REMATCH[5]}
  local port=${BASH_REMATCH[7]:-5432} database=${BASH_REMATCH[8]} query=${BASH_REMATCH[10]}
  PGUSER=$(tpn_urldecode "$user"); PGHOST=$host; PGPORT=$port
  PGDATABASE=$(tpn_urldecode "$database")
  export PGUSER PGHOST PGPORT PGDATABASE
  if [[ "&$query&" =~ \&sslmode=([a-z-]+)\& ]]; then export PGSSLMODE=${BASH_REMATCH[1]}; fi
  if [[ -n "$password" ]]; then
    TPN_PGPASSFILE=$(mktemp)
    printf '*:*:*:*:%s\n' "$(tpn_pgpass_escape "$(tpn_urldecode "$password")")" > "$TPN_PGPASSFILE"
    export PGPASSFILE=$TPN_PGPASSFILE
  fi
  unset DATABASE_URL
}
