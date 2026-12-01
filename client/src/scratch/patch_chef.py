path1 = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages\ChefAtelierView.tsx'
with open(path1, 'r', encoding='utf-8') as f:
    lines1 = f.readlines()

new1 = []
i = 0
while i < len(lines1):
    l = lines1[i]
    # Replace old header block lines 264-282
    if '      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">' in l:
        # Look ahead for the icon span
        lookahead = ''.join(lines1[i:i+15])
        if 'Cockpit Chef' in lookahead:
            new1.append('      <div className="page-header">\n')
            new1.append('        <div>\n')
            new1.append('          <h1 className="page-title">\U0001f4ca Cockpit Responsable d\'Atelier</h1>\n')
            new1.append('          <p className="page-subtitle">Supervision temps r\u00e9el \u00b7 KPI \u00b7 Flux WIP \u00b7 Performance op\u00e9rateurs</p>\n')
            new1.append('        </div>\n')
            new1.append('        <div className="flex gap-2">\n')
            # skip old lines until closing </div> of header
            i += 1
            depth = 1
            while i < len(lines1) and depth > 0:
                ll = lines1[i]
                depth += ll.count('<div') - ll.count('</div')
                i += 1
            new1.append('        </div>\n')
            new1.append('      </div>\n')
            continue
    new1.append(l)
    i += 1

with open(path1, 'w', encoding='utf-8') as f:
    f.writelines(new1)
print(f'ChefAtelierView: {len(lines1)} -> {len(new1)} lines')

# Configuration.tsx: fix wrapper and title
path2 = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages\Configuration.tsx'
with open(path2, 'r', encoding='utf-8') as f:
    src2 = f.read()

src2 = src2.replace(
    '    <div className="p-6">\n      <h1 className="text-2xl font-bold text-slate-900 mb-6">Configuration</h1>',
    '    <div className="page-wrapper">\n      <div className="page-header" style={{marginBottom:24}}>\n        <div>\n          <h1 className="page-title">\u2699\ufe0f Configuration &amp; Administration</h1>\n          <p className="page-subtitle">Gestion des comptes, postes, \u00e9quipes, OF et param\u00e8tres syst\u00e8me</p>\n        </div>\n      </div>'
)
# Fix modal overlay to use CSS class
src2 = src2.replace(
    'className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"',
    'className="modal-overlay"'
)
src2 = src2.replace(
    'className="bg-white rounded-xl p-6 w-full max-w-lg shadow-2xl border-2 border-red-300"',
    'className="modal-box" style={{border:"2px solid #fca5a5",maxWidth:520}}'
)

with open(path2, 'w', encoding='utf-8') as f:
    f.write(src2)
print('Configuration.tsx done')

# Workers.tsx
path3 = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages\Workers.tsx'
with open(path3, 'r', encoding='utf-8') as f:
    src3 = f.read()
src3 = src3.replace('className="p-6 space-y-6"', 'className="page-wrapper space-y-5"')
src3 = src3.replace('className="p-6"', 'className="page-wrapper"')
with open(path3, 'w', encoding='utf-8') as f:
    f.write(src3)
print('Workers.tsx done')

# AuditPage.tsx
path4 = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages\AuditPage.tsx'
with open(path4, 'r', encoding='utf-8') as f:
    src4 = f.read()
src4 = src4.replace('className="p-6 space-y-6"', 'className="page-wrapper space-y-5"')
src4 = src4.replace('className="p-6"', 'className="page-wrapper"')
with open(path4, 'w', encoding='utf-8') as f:
    f.write(src4)
print('AuditPage.tsx done')
