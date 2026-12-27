with open(r'C:\GitHub\ai_pitch_agent\frontend\src\features\MarketingData.jsx', 'r') as f:
    content = f.read()

# Find the table section
table_start = content.find('<table>')
table_end = content.find('</table>') + len('</table>')

table_section = content[table_start:table_end]
print("Full table section:")
print(table_section)
print("---")
print("Length:", len(table_section))