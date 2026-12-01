import sys

# ---- ProductionGrid.tsx ----
path = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages\ProductionGrid.tsx'
with open(path, 'r', encoding='utf-8') as f:
    src = f.read()

# Fix header - old flex layout -> page-header
old1 = '      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">'
new1 = '      <div className="page-header">'
if old1 in src:
    src = src.replace(old1, new1, 1)
    print('Fixed outer header div')
else:
    print('Outer header div NOT FOUND')

# Remove emoji span + nested div wrapper (simplify)
old2 = '''          <div className="flex items-center gap-3">
            <span className="text-3xl">\U0001f4cb</span>
            <div>
              <h1 className="page-title">Saisie de Production \u2013 Tableau Op\u00e9rateurs \u00d7 Heures</h1>'''
new2 = '''          <div>
              <h1 className="page-title">\u2328\ufe0f Grille Saisie Production</h1>'''
if old2 in src:
    src = src.replace(old2, new2, 1)
    print('Fixed icon+title')
else:
    print('icon+title NOT FOUND')

# Close the removed nested div
old3 = '''            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-secondary text-sm py-2.5 px-4 shadow-sm"
            onClick={() => handleSaveAll(false)}
            disabled={saving}
          >
            {saving ? '\u23f3...' : '\U0001f4be Enregistrer (Brouillon)'}
          </button>
          <button
            className="btn-primary text-sm py-2.5 px-5 shadow-md"
            onClick={() => handleSaveAll(true)}
            disabled={saving}
          >
            {saving ? '\u23f3...' : '\U0001f4e4 Soumettre au Chef d\u2019Atelier'}
          </button>
        </div>'''
new3 = '''          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-secondary" onClick={() => handleSaveAll(false)} disabled={saving}>
            {saving ? '\u23f3 \u2026' : '\U0001f4be Brouillon'}
          </button>
          <button className="btn btn-primary" onClick={() => handleSaveAll(true)} disabled={saving}>
            {saving ? '\u23f3 \u2026' : '\U0001f4e4 Soumettre au Chef'}
          </button>
        </div>'''
if old3 in src:
    src = src.replace(old3, new3, 1)
    print('Fixed buttons')
else:
    print('Buttons NOT FOUND')

# Fix subtitle div
old4 = '              <div className="flex flex-wrap items-center gap-2 mt-0.5 text-sm text-gray-500">'
new4 = '              <div className="flex flex-wrap items-center gap-2 mt-1">'
src = src.replace(old4, new4, 1)

old5 = '                <span>Op\u00e9rateurs en lignes \u2022 Heures en colonnes (sans rebut/retouche)</span>'
new5 = '                <span className="page-subtitle">Op\u00e9rateurs \u00d7 Heures \u00b7 sans rebut/retouche</span>'
src = src.replace(old5, new5, 1)

# Fix matrix thead
src = src.replace(
    'className="bg-slate-800 text-white"',
    'className="bg-slate-900 text-white"'
)

with open(path, 'w', encoding='utf-8') as f:
    f.write(src)
print('ProductionGrid.tsx written OK')
