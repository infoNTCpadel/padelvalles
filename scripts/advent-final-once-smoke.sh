#!/usr/bin/env bash
# Test de fum del gran sorteig final de l'Advent amb l'ONCE.
# Arrenca sempre amb DATA_DIR temporal i un Brevo fals local: no toca dades
# reals ni envia correus de veritat.
set -u
cd "$(dirname "$0")/.."
PORT="${PORT:-3227}"
MAIL_PORT="${MAIL_PORT:-3228}"
BASE="http://127.0.0.1:$PORT"
TMPD="$(mktemp -d /tmp/pv-advent-final-test-XXXXXX)"
MAIL_LOG="$TMPD/mail.log"
: > "$MAIL_LOG"

python3 - "$MAIL_PORT" "$MAIL_LOG" > "$TMPD/mail-server.log" 2>&1 <<'PY' &
import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
port = int(sys.argv[1]); log_path = sys.argv[2]
class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw or b'{}')
        except Exception:
            data = {}
        with open(log_path, 'a', encoding='utf-8') as f:
            f.write(f"{self.path}\t{data.get('subject','')}\t{(data.get('to') or [{}])[0].get('email','')}\n")
        body = b'{}'
        self.send_response(201)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *args):
        pass
HTTPServer(('127.0.0.1', port), Handler).serve_forever()
PY
MAIL_SRV=$!

DATA_DIR="$TMPD/data" PORT="$PORT" ADVENT_SIM_DATE=2026-12-29 \
  SESSION_SECRET=test-secret ADMIN_EMAIL=admin@prova.local ADMIN_PASSWORD=adminprova123 \
  APP_URL="$BASE" BREVO_API_KEY=test-key BREVO_API_BASE="http://127.0.0.1:$MAIL_PORT" \
  node src/index.js > "$TMPD/server.log" 2>&1 &
SRV=$!

neteja() {
  kill "$SRV" "$MAIL_SRV" 2>/dev/null
  wait "$SRV" "$MAIL_SRV" 2>/dev/null
  rm -rf "$TMPD"
}
trap neteja EXIT

ok=0; ko=0
check() {
  if [ "$1" -eq 0 ]; then echo "✅ $2"; ok=$((ok+1)); else echo "❌ $2"; ko=$((ko+1)); fi
}
conte() { grep -q -- "$2" "$1"; }
no_conte() { ! grep -q -- "$2" "$1"; }
sql() { sqlite3 "$TMPD/data/padelvalles.db" "$1"; }
igual() { [ "$1" = "$2" ]; }

for _ in $(seq 1 80); do curl -sf "$BASE/" >/dev/null 2>&1 && break; sleep 0.25; done
curl -sf "$BASE/" >/dev/null 2>&1; check $? "servidor de prova aixecat amb DATA_DIR temporal"

JAR_A="$TMPD/a.cookies"; JAR_B="$TMPD/b.cookies"; JAR_C="$TMPD/c.cookies"; JAR_ADM="$TMPD/adm.cookies"
registra() { # jar nom email
  curl -s -c "$1" -b "$1" -o /dev/null -X POST "$BASE/registre" \
    --data-urlencode "nom=$2" --data-urlencode "email=$3" \
    --data-urlencode "contrasenya=prova123" --data-urlencode "next=/calendari"
}
registra "$JAR_A" "Anna Maria Prova" "anna@prova.local"
registra "$JAR_B" "Bernat Soler" "bernat@prova.local"
registra "$JAR_C" "Carla Puig" "carla@prova.local"
AID="$(sql "SELECT id FROM users WHERE email='anna@prova.local'")"
BID="$(sql "SELECT id FROM users WHERE email='bernat@prova.local'")"
CID="$(sql "SELECT id FROM users WHERE email='carla@prova.local'")"
[ -n "$AID" ] && [ -n "$BID" ] && [ -n "$CID" ]; check $? "tres participants sintètics registrats"

# Participacions: Anna 20, Bernat 5, Carla 1. Total 26.
sql "INSERT INTO advent_entries (user_id, source, points) VALUES ($AID, 'open', 20), ($BID, 'open', 5), ($CID, 'open', 1);"
igual "$(sql "SELECT SUM(points) FROM advent_entries")" "26"; check $? "suma de participacions = 26"

curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/entra" \
  --data-urlencode "email=admin@prova.local" --data-urlencode "contrasenya=adminprova123"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" "$BASE/admin/advent" > "$TMPD/admin.html"
conte "$TMPD/admin.html" "Gran sorteig final amb l'ONCE"; check $? "l'admin mostra el flux ONCE"

curl -s "$BASE/calendari/sorteig-final" > "$TMPD/final-abans.html"
conte "$TMPD/final-abans.html" "encara no està publicada"; check $? "abans de congelar, la pàgina pública explica que falta la llista"

curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/congela"
igual "$(sql "SELECT total_entries || ':' || participants_count || ':' || version FROM advent_final_lists WHERE status='publicada'")" "26:3:1"
check $? "llista v1 congelada amb 26 participacions i 3 participants"
igual "$(sql "SELECT group_concat(range_start || '-' || range_end, ',') FROM (SELECT * FROM advent_final_ranges ORDER BY range_start)")" "0-76922,76923-96152,96153-99999"
check $? "trams proporcionals exactes per a 20/5/1 participacions"
igual "$(sql "SELECT COUNT(*) FROM advent_final_ranges WHERE range_start > range_end")" "0"
check $? "cap tram invertit"
igual "$(sql "SELECT MIN(range_start) || ':' || MAX(range_end) || ':' || SUM(range_end-range_start+1) FROM advent_final_ranges")" "0:99999:100000"
check $? "cobertura completa 00000–99999 sense buits"
igual "$(sql "SELECT COUNT(*) FROM advent_final_ranges a JOIN advent_final_ranges b ON a.list_id=b.list_id AND a.id<b.id AND a.range_start<=b.range_end AND b.range_start<=a.range_end")" "0"
check $? "cap solapament entre trams"

curl -s "$BASE/calendari/sorteig-final" > "$TMPD/final.html"
conte "$TMPD/final.html" "Anna M."; check $? "la llista pública mostra nom de pila i inicial"
no_conte "$TMPD/final.html" "anna@prova.local"; check $? "la llista pública no exposa emails"
CODE_A="$(sql "SELECT participant_code FROM advent_final_ranges WHERE user_id=$AID")"
curl -s "$BASE/calendari/sorteig-final?q=$CODE_A" > "$TMPD/final-codi.html"
conte "$TMPD/final-codi.html" "00000–76922"; check $? "el cercador per codi troba el tram d'Anna"
curl -s "$BASE/calendari/sorteig-final?numero=76923" > "$TMPD/final-numero.html"
conte "$TMPD/final-numero.html" "Bernat S."; check $? "el comprovador assigna el límit 76923 a Bernat"

curl -s -D "$TMPD/csv.headers" "$BASE/calendari/sorteig-final.csv" > "$TMPD/trams.csv"
CSV_SHA="$(sha256sum "$TMPD/trams.csv" | cut -d' ' -f1)"
DB_SHA="$(sql "SELECT csv_sha256 FROM advent_final_lists WHERE status='publicada'")"
igual "$CSV_SHA" "$DB_SHA"; check $? "SHA-256 del CSV descarregat coincideix amb la llista"
conte "$TMPD/final.html" "$DB_SHA"; check $? "la pàgina pública mostra la mateixa empremta SHA-256"
conte "$TMPD/csv.headers" "X-CSV-SHA256: $DB_SHA"; check $? "la capçalera del CSV porta la mateixa empremta"

curl -s -c "$JAR_A" -b "$JAR_A" "$BASE/calendari" > "$TMPD/cal-a.html"
conte "$TMPD/cal-a.html" "00000–76922"; check $? "Anna veu el seu tram a /calendari"
curl -s -c "$JAR_A" -b "$JAR_A" "$BASE/elmeucompte" > "$TMPD/compte-a.html"
conte "$TMPD/compte-a.html" "$CODE_A"; check $? "Anna veu el seu codi i tram al perfil"

# Correus: vista prèvia sense enviament, confirmació obligatòria i idempotència.
curl -s -c "$JAR_ADM" -b "$JAR_ADM" "$BASE/admin/advent/final/correus?tipus=tram" > "$TMPD/correu-preview.html"
conte "$TMPD/correu-preview.html" "Els teus números per al gran premi final"; check $? "vista prèvia del correu del tram"
igual "$(grep -c "Els teus números" "$MAIL_LOG" || true)" "0"; check $? "la vista prèvia no envia cap correu"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/correus/envia" \
  --data "tipus=tram" --data "confirmacio=NO"
igual "$(grep -c "Els teus números" "$MAIL_LOG" || true)" "0"; check $? "sense escriure ENVIA no s'envia res"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/correus/envia" \
  --data "tipus=tram" --data "confirmacio=ENVIA"
igual "$(grep -c "Els teus números" "$MAIL_LOG" || true)" "3"; check $? "enviament del tram als 3 participants (Brevo fals)"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/correus/envia" \
  --data "tipus=tram" --data "confirmacio=ENVIA"
igual "$(grep -c "Els teus números" "$MAIL_LOG" || true)" "3"; check $? "repetir l'enviament del tram no duplica correus"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" "$BASE/admin/advent/final/correus?tipus=recordatori" > "$TMPD/recordatori-preview.html"
conte "$TMPD/recordatori-preview.html" "Avui es decideix el gran premi final"; check $? "vista prèvia del recordatori del 28"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/correus/envia" \
  --data "tipus=recordatori" --data "confirmacio=ENVIA"
igual "$(grep -c "Avui es decideix" "$MAIL_LOG" || true)" "3"; check $? "recordatori del 28 als 3 participants (Brevo fals)"

# Resultat ONCE, bloqueig mentre està pendent i suplent.
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/resultat" \
  --data "once_date=2026-12-28" --data "once_number=1234"
igual "$(sql "SELECT COUNT(*) FROM advent_final_results")" "0"; check $? "un número que no té cinc xifres no es registra"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/resultat" \
  --data "once_date=2026-12-28" --data "once_number=76922"
igual "$(sql "SELECT winner_user_id || ':' || claim_status || ':' || claim_deadline FROM advent_final_results ORDER BY id DESC LIMIT 1")" "$AID:pendent:2027-01-04"
check $? "76922 dona Anna com a guanyadora pendent de reclamació"
curl -s "$BASE/calendari/sorteig-final" > "$TMPD/final-resultat.html"
conte "$TMPD/final-resultat.html" "Anna M."; check $? "el resultat és públic a la pàgina del sorteig"
igual "$(sql "SELECT winner_user_id FROM advent_draws WHERE scope='final' AND publicat=1")" "$AID"
check $? "el guanyador també queda sincronitzat a advent_draws"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/resultat" \
  --data "once_date=2026-12-29" --data "once_number=76923"
igual "$(sql "SELECT COUNT(*) FROM advent_final_results")" "1"; check $? "no es pot registrar un suplent mentre la reclamació està pendent"
RESULT_ID="$(sql "SELECT id FROM advent_final_results ORDER BY id LIMIT 1")"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/reclamacio" \
  --data "id=$RESULT_ID" --data "claim_status=no_reclamat"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/resultat" \
  --data "once_date=2026-12-29" --data "once_number=00001"
igual "$(sql "SELECT COUNT(*) FROM advent_final_results")" "1"; check $? "si el suplent torna a caure al mateix tram, es rebutja"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/resultat" \
  --data "once_date=2026-12-29" --data "once_number=76923"
igual "$(sql "SELECT winner_user_id FROM advent_final_results ORDER BY id DESC LIMIT 1")" "$BID"
check $? "el suplent 76923 dona Bernat com a guanyador"
RESULT2_ID="$(sql "SELECT id FROM advent_final_results ORDER BY id DESC LIMIT 1")"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/reclamacio" \
  --data "id=$RESULT2_ID" --data "claim_status=reclamat"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/resultat" \
  --data "once_date=2026-12-30" --data "once_number=99999"
igual "$(sql "SELECT COUNT(*) FROM advent_final_results")" "2"; check $? "un cop reclamat, no s'accepten més resultats"
curl -s -c "$JAR_ADM" -b "$JAR_ADM" -o /dev/null -X POST "$BASE/admin/advent/final/congela"
igual "$(sql "SELECT COUNT(*) FROM advent_final_lists")" "1"; check $? "després d'un resultat no es pot substituir la llista"

curl -s "$BASE/calendari/bases" > "$TMPD/bases.html"
conte "$TMPD/bases.html" "Cupó Diari de l'ONCE"; check $? "les bases expliquen el mètode ONCE"
conte "$TMPD/bases.html" "no està patrocinada, avalada ni administrada per Instagram, Meta Platforms ni l'ONCE"
check $? "les bases diuen que no hi ha afiliació amb l'ONCE"
conte "$TMPD/bases.html" "màxim de 2 participacions al dia"; check $? "les bases limiten Instagram a +2 al dia"

for ruta in "/" "/calendari" "/calendari/bases" "/calendari/sorteig-final"; do
  CODI="$(curl -s -o /dev/null -w '%{http_code}' "$BASE$ruta")"
  igual "$CODI" "200"; check $? "ruta $ruta respon 200"
done

echo
echo "Resultat: $ok correctes, $ko fallades"
if [ "$ko" -gt 0 ]; then
  echo "--- Darrers logs del servidor de prova ---"
  tail -40 "$TMPD/server.log"
  exit 1
fi
echo "Tots els tests del sorteig final ONCE han passat. ⭐"
