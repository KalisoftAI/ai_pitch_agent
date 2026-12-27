with open(r'C:\GitHub\ai_pitch_agent\frontend\src\features\MarketingData.jsx', 'r') as f:
    content = f.read()

# Find the exact archive table section
idx = content.find('<th>Archive</th>')
if idx >= 0:
    # Get the table from thead to tbody end
    table_start = content.rfind('<table>', 0, idx)
    table_end = content.find('</table>', idx) + len('</table>')
    actual_table = content[table_start:table_end]
    
    print('Actual table from file:')
    print(actual_table)
    print('---')
    print('Length:', len(actual_table))
    
    # Now create the replacement
    new_table = "<div className=\"table-container\">\n"
    new_table += "              <div className=\"table-header\">\n"
    new_table += "                <div>Archive</div>\n"
    new_table += "                <div>Status</div>\n"
    new_table += "                <div>Raw messages</div>\n"
    new_table += "                <div>New</div>\n"
    new_table += "                <div>Duplicates</div>\n"
    new_table += "                <div>Bytes</div>\n"
    new_table += "              </div>\n"
    new_table += "              <div className=\"table-content\">\n"
    new_table += "                {archives.map((archive) => (\n"
    new_table += "                  <div key={archive.id || archive.filename} className=\"table-row\">\n"
    new_table += "                    <div className=\"table-cell\"><b>{archive.filename}</b><br /><small>{archive.sha256?.slice(0, 16)}</small></div>\n"
    new_table += "                    <div className=\"table-cell\"><Pill tone={archive.processing_status === \"approved\" ? \"approved\" : \"rejected\"}>{archive.processing_status}</Pill></div>\n"
    new_table += "                    <div className=\"table-cell\">{archive.raw_messages}</div>\n"
    new_table += "                    <div className=\"table-cell\">{archive.new_messages}</div>\n"
    new_table += "                    <div className=\"table-cell\">{archive.duplicate_messages}</div>\n"
    new_table += "                    <div className=\"table-cell\">{archive.bytes}</div>\n"
    new_table += "                  </div>\n"
    new_table += "                ))}\n"
    new_table += "              </div>\n"
    new_table += "            </div>"
    
    # Replace
    new_content = content.replace(actual_table, new_table)
    
    with open(r'C:\GitHub\ai_pitch_agent\frontend\src\features\MarketingData.jsx', 'w') as f:
        f.write(new_content)
    
    print('\\nReplacement completed successfully')
else:
    print('Archive thead not found')