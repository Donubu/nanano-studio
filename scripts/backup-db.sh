#!/bin/bash
# ============================================================
# Backup local (dump) de la BD indicada. NO importa nada a ningún lado:
# contra la BD solo corren mysqldump y SELECTs — 100% lectura.
#
#   ./scripts/backup-db.sh              # usa .env.gcp (default)
#   ./scripts/backup-db.sh gcp          # usa .env.gcp
#   ./scripts/backup-db.sh production   # usa .env.production
#
# El dump queda en ./backups/<db>_<fuente>_<timestamp>.sql.gz (gitignoreado).
# Incluye schema + datos + rutinas/triggers/events para que sea restaurable
# completo con un usuario admin donde se necesite.
#
# Si el mysqldump local es viejo (5.7) y falla contra MySQL 8.x:
#   MYSQLDUMP_BIN=/ruta/mysqldump MYSQL_BIN=/ruta/mysql ./scripts/backup-db.sh
# ============================================================
set -euo pipefail

cd "$(dirname "$0")/.."

SOURCE="${1:-gcp}"
case "$SOURCE" in
  gcp)               ENV_FILE=".env.gcp" ;;
  production|prod)   ENV_FILE=".env.production"; SOURCE="production" ;;
  *) echo "Uso: $0 [gcp|production]  (default: gcp)" >&2; exit 1 ;;
esac

MYSQLDUMP_BIN="${MYSQLDUMP_BIN:-mysqldump}"
MYSQL_BIN="${MYSQL_BIN:-mysql}"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
log()  { echo -e "${GREEN}[backup-db]${NC} $1"; }
warn() { echo -e "${YELLOW}[backup-db]${NC} $1"; }
err()  { echo -e "${RED}[backup-db]${NC} $1" >&2; }

get_var() {
  # Última definición gana; tolera comillas y CR de Windows.
  grep -E "^${2}=" "$1" | tail -1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

[ -f "$ENV_FILE" ] || { err "No existe $ENV_FILE"; exit 1; }

DB_HOST=$(get_var "$ENV_FILE" DB_HOST); DB_PORT=$(get_var "$ENV_FILE" DB_PORT)
DB_USER=$(get_var "$ENV_FILE" DB_USER); DB_PASS=$(get_var "$ENV_FILE" DB_PASSWORD)
DB_NAME=$(get_var "$ENV_FILE" DB_NAME)

for v in DB_HOST DB_PORT DB_USER DB_PASS DB_NAME; do
  [ -n "${!v}" ] || { err "Variable $v vacía en $ENV_FILE"; exit 1; }
done

DUMP_MAJOR=$("$MYSQLDUMP_BIN" --version 2>/dev/null | grep -oE 'Distrib [0-9]+' | grep -oE '[0-9]+' || echo 0)
if [ "${DUMP_MAJOR:-0}" -lt 8 ]; then
  warn "mysqldump local es <8 ($("$MYSQLDUMP_BIN" --version 2>/dev/null | head -1))."
  warn "Suele funcionar contra MySQL 8.x; si falla usa MYSQLDUMP_BIN=/ruta/a/mysqldump8"
fi

db_query() { MYSQL_PWD="$DB_PASS" "$MYSQL_BIN" -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" --connect-timeout=10 -N -e "$1"; }

log "Fuente: $SOURCE ($ENV_FILE) → $DB_HOST:$DB_PORT/$DB_NAME (SOLO LECTURA)"
db_query "SELECT 1" >/dev/null || { err "No conecta a la BD"; exit 1; }

TABLES=$(db_query "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB_NAME'")
SIZE_MB=$(db_query "SELECT ROUND(SUM(data_length+index_length)/1024/1024) FROM information_schema.tables WHERE table_schema='$DB_NAME'")
log "$TABLES tablas, ~${SIZE_MB} MB de datos+índices"

mkdir -p backups
STAMP=$(date +%Y%m%d_%H%M%S)
DUMP_FILE="backups/${DB_NAME}_${SOURCE}_${STAMP}.sql.gz"

log "Dumpeando a $DUMP_FILE (snapshot consistente, sin locks)..."
MYSQL_PWD="$DB_PASS" "$MYSQLDUMP_BIN" \
  -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" \
  --single-transaction --quick \
  --routines --triggers --events \
  --set-gtid-purged=OFF \
  --no-tablespaces \
  --default-character-set=utf8mb4 \
  "$DB_NAME" | gzip > "$DUMP_FILE"

# ---- Verificación del dump ----
gzip -t "$DUMP_FILE" || { err "El gzip quedó corrupto"; exit 1; }
if ! gunzip -c "$DUMP_FILE" | tail -5 | grep -q "Dump completed"; then
  err "El dump no termina con 'Dump completed' — probablemente quedó incompleto."
  err "Revisa el archivo antes de confiar en él: $DUMP_FILE"
  exit 1
fi

DUMP_SIZE=$(du -h "$DUMP_FILE" | cut -f1)
log "OK: backup completo y verificado."
echo ""
echo "  Archivo:  $DUMP_FILE"
echo "  Tamaño:   $DUMP_SIZE (comprimido)"
echo "  Fuente:   $DB_HOST:$DB_PORT/$DB_NAME ($TABLES tablas, ~${SIZE_MB} MB)"
echo ""
log "La BD de origen NO fue modificada."
