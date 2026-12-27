with open(r'C:\GitHub\ai_pitch_agent\frontend\src\features\MarketingData.jsx', 'r') as f:
    content = f.read()

# Find the table section
table_start = content.find('<table>')
table_end = content.find('</table>') + len('</table>')

if table_start >= 0 and table_end > table_start:
    table_section = content[table_start:table_end]
    print("Found table section")
    print("Table starts at index:", table_start)
    print("Table ends at index:", table_end)
    print("Table section (first 300 chars):", table_section[:300])
else:
    print("Table not found with expected pattern")
    # Try alternative search
    if '<table>' in content:
        print("'<table>' found in content")
    if '</table>' in content:
        print("'</table>' found in content")