import sys

path = r'C:\Users\benza\Stage\livebox-monitor\client\src\pages\QualityOperatorPage.tsx'
with open(path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

new_lines = []
skip_until = -1
i = 0
while i < len(lines):
    line = lines[i]
    # Find the old header block to replace (lines 211-219)
    if '      <div>' in line and i < len(lines)-1 and 'flex items-center gap-3' in lines[i+1]:
        # Insert new header
        new_lines.append('      <div className="page-header">\n')
        new_lines.append('        <div>\n')
        new_lines.append('          <h1 className="page-title">\U0001f3af Qualit\u00e9 par Op\u00e9rateur</h1>\n')
        new_lines.append('          <p className="page-subtitle">Rebuts, retouches &amp; conformit\u00e9 par op\u00e9rateur</p>\n')
        new_lines.append('        </div>\n')
        new_lines.append('      </div>\n')
        # skip old 9 lines (211-219)
        skip_until = i + 9
        i += 1
        continue
    if i <= skip_until:
        i += 1
        continue
    new_lines.append(line)
    i += 1

with open(path, 'w', encoding='utf-8') as f:
    f.writelines(new_lines)
print(f'Done - {len(lines)} -> {len(new_lines)} lines')
