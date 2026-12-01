import sys

# ---- QualityOperatorPage.tsx ----
path = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages\QualityOperatorPage.tsx'
with open(path, 'r', encoding='utf-8') as f:
    src = f.read()

old = '''      <div>
        <div className="flex items-center gap-3">
          <span className="text-3xl">\U0001f3af</span>
          <div>
            <h1 className="page-title">Qualit\u00e9 par Op\u00e9rateur \u2013 Taux de Rebuts &amp; Retouches</h1>
            <p className="page-subtitle">Suivi d\u00e9di\u00e9 des rebuts, retouches et taux de conformit\u00e9 pour chaque op\u00e9rateur</p>
          </div>
        </div>
      </div>'''
new = '''      <div className="page-header">
        <div>
          <h1 className="page-title">\U0001f3af Qualit\u00e9 par Op\u00e9rateur</h1>
          <p className="page-subtitle">Rebuts, retouches et conformit\u00e9 par op\u00e9rateur \u00b7 s\u00e9par\u00e9 de la grille de production</p>
        </div>
      </div>'''
if old in src:
    src = src.replace(old, new, 1)
    print('QualityOperatorPage header REPLACED')
else:
    print('QualityOperatorPage header NOT FOUND')

# Fix KPI card styles
src = src.replace(
    '<span className="text-xs text-blue-700 font-semibold uppercase">Volume Analys\u00e9</span>',
    '<span className="kpi-label text-blue-700">Volume Analys\u00e9</span>'
)
src = src.replace(
    '<span className="text-2xl font-bold text-blue-900">{totals.base} pcs</span>',
    '<span className="kpi-value">{totals.base} <span style={{fontSize:14}}>pcs</span></span>'
)
src = src.replace(
    '<span className="text-xs text-blue-600">{operatorQualityStats.length} op\u00e9rateur(s)</span>',
    '<span className="kpi-trend text-blue-600">{operatorQualityStats.length} op\u00e9rateur(s)</span>'
)
src = src.replace(
    '<span className="text-xs text-red-700 font-semibold uppercase">Taux de Rebut Global</span>',
    '<span className="kpi-label text-red-700">Taux de Rebut Global</span>'
)
src = src.replace(
    '<span className="text-2xl font-bold text-red-700">{totals.rejectRate}%</span>',
    '<span className="kpi-value text-red-600">{totals.rejectRate}%</span>'
)
src = src.replace(
    '<span className="text-xs text-red-600">{totals.rej} pi\u00e8ces rebut\u00e9es</span>',
    '<span className="kpi-trend text-red-600">{totals.rej} pi\u00e8ces rebut\u00e9es</span>'
)
src = src.replace(
    '<span className="text-xs text-amber-700 font-semibold uppercase">Taux de Retouche Global</span>',
    '<span className="kpi-label text-amber-700">Taux de Retouche Global</span>'
)
src = src.replace(
    '<span className="text-2xl font-bold text-amber-800">{totals.reworkRate}%</span>',
    '<span className="kpi-value text-amber-700">{totals.reworkRate}%</span>'
)
src = src.replace(
    '<span className="text-xs text-amber-600">{totals.rew} pi\u00e8ces en retouche</span>',
    '<span className="kpi-trend text-amber-600">{totals.rew} pi\u00e8ces en retouche</span>'
)
src = src.replace(
    '<span className="text-xs text-green-700 font-semibold uppercase">Conformit\u00e9 Globale</span>',
    '<span className="kpi-label text-emerald-700">Conformit\u00e9 Globale</span>'
)
src = src.replace(
    '<span className="text-2xl font-bold text-green-800">{totals.conformRate}%</span>',
    '<span className="kpi-value text-emerald-700">{totals.conformRate}%</span>'
)
src = src.replace(
    '<span className="text-xs text-green-600">Qualit\u00e9 nette op\u00e9rateurs</span>',
    '<span className="kpi-trend text-emerald-600">Qualit\u00e9 nette op\u00e9rateurs</span>'
)

# Fix Declaration form card
src = src.replace(
    '<div className="lg:col-span-4 card border-blue-200">',
    '<div className="lg:col-span-4 card" style={{borderTop:"4px solid #2563eb"}}>'
)

with open(path, 'w', encoding='utf-8') as f:
    f.write(src)
print('QualityOperatorPage.tsx done')

# ---- ChefAtelierView.tsx ----
path2 = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages\ChefAtelierView.tsx'
with open(path2, 'r', encoding='utf-8') as f:
    src2 = f.read()

# Replace common old patterns
src2 = src2.replace('className="p-6 space-y-6"', 'className="page-wrapper space-y-5"')
src2 = src2.replace('className="p-5 space-y-5"', 'className="page-wrapper space-y-5"')
src2 = src2.replace('text-gray-900', 'text-slate-900')
src2 = src2.replace('text-gray-500', 'text-slate-500')
src2 = src2.replace('text-gray-400', 'text-slate-400')
src2 = src2.replace('text-gray-700', 'text-slate-700')
src2 = src2.replace('border-gray-100', 'border-slate-100')
src2 = src2.replace('border-gray-200', 'border-slate-200')
src2 = src2.replace('bg-gray-50', 'bg-slate-50')

with open(path2, 'w', encoding='utf-8') as f:
    f.write(src2)
print('ChefAtelierView.tsx done')

# ---- Configuration.tsx ----
path3 = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages\Configuration.tsx'
with open(path3, 'r', encoding='utf-8') as f:
    src3 = f.read()

src3 = src3.replace('className="p-6 space-y-6"', 'className="page-wrapper space-y-5"')
src3 = src3.replace('className="p-5 space-y-5"', 'className="page-wrapper space-y-5"')
src3 = src3.replace('text-gray-900', 'text-slate-900')
src3 = src3.replace('text-gray-500', 'text-slate-500')
src3 = src3.replace('text-gray-400', 'text-slate-400')
src3 = src3.replace('text-gray-700', 'text-slate-700')
src3 = src3.replace('border-gray-', 'border-slate-')
src3 = src3.replace('bg-gray-50', 'bg-slate-50')
src3 = src3.replace('bg-gray-100', 'bg-slate-100')
src3 = src3.replace('hover:bg-gray-50', 'hover:bg-slate-50')

with open(path3, 'w', encoding='utf-8') as f:
    f.write(src3)
print('Configuration.tsx done')

# ---- Remaining pages ----
import os, glob
pages_dir = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages'
for fname in glob.glob(os.path.join(pages_dir, '*.tsx')):
    with open(fname, 'r', encoding='utf-8') as f:
        c = f.read()
    orig = c
    c = c.replace('text-gray-900', 'text-slate-900')
    c = c.replace('text-gray-700', 'text-slate-700')
    c = c.replace('text-gray-500', 'text-slate-500')
    c = c.replace('text-gray-400', 'text-slate-400')
    c = c.replace('text-gray-300', 'text-slate-300')
    c = c.replace('border-gray-100', 'border-slate-100')
    c = c.replace('border-gray-200', 'border-slate-200')
    c = c.replace('bg-gray-50', 'bg-slate-50')
    c = c.replace('bg-gray-100', 'bg-slate-100')
    c = c.replace('bg-gray-800', 'bg-slate-800')
    c = c.replace('bg-gray-900', 'bg-slate-900')
    c = c.replace('hover:bg-gray-50', 'hover:bg-slate-50')
    c = c.replace('hover:bg-gray-100', 'hover:bg-slate-100')
    c = c.replace('className="p-6 space-y-6"', 'className="page-wrapper space-y-5"')
    c = c.replace('className="p-5 space-y-5"', 'className="page-wrapper space-y-5"')
    if c != orig:
        with open(fname, 'w', encoding='utf-8') as f:
            f.write(c)
        print(f'  updated: {os.path.basename(fname)}')

print('All pages done')
