with open(r'C:\GitHub\ai_pitch_agent\frontend\src\features\MarketingData.jsx', 'r') as f:
    content = f.read()

# The archive table section - replace with div-based approach
# Original: <table>...<tbody>...</tbody>...</table>
# New: <div className="table-container">...</div>

old_archive_table = """<table>
              <thead><tr><th>Archive</th><th>Status</th><th>Raw messages</th><th>New</th><th>Duplicates</th><th>Bytes</th></tr></thead>
              <tbody>
                {archives.map((archive) => (
                  <tr key={archive.id || archive.filename}>
                    <td><b>{archive.filename}</b><br /><small>{archive.sha256?.slice(0, 16)}</small></td>
                    <td><Pill tone={archive.processing_status === "processed" ? "approved" : "rejected"}>{archive.processing_status}</Pill></td>
                    <td>{archive.raw_messages}</td>
                    <td>{archive.new_messages}</td>
                    <td>{archive.duplicate_messages}</td>
                    <td>{archive.bytes}</td>
                  </tr>
                ))}
              </tbody>
            </table>"""

new_archive_table = """<div className="table-container">
              <div className="table-header">
                <div>Archive</div>
                <div>Status</div>
                <div>Raw messages</div>
                <div>New</div>
                <div>Duplicates</div>
                <div>Bytes</div>
              </div>
              <div className="table-content">
                {archives.map((archive) => (
                  <div key={archive.id || archive.filename} className="table-row">
                    <div className="table-cell"><b>{archive.filename}</b><br /><small>{archive.sha256?.slice(0, 16)}</small></div>
                    <div className="table-cell"><Pill tone={archive.processing_status === "approved" ? "approved" : "rejected"}>{archive.processing_status}</Pill></div>
                    <div className="table-cell">{archive.raw_messages}</div>
                    <div className="table-cell">{archive.new_messages}</div>
                    <div className="table-cell">{archive.duplicate_messages}</div>
                    <div className="table-cell">{archive.bytes}</div>
                  </div>
                ))}
              </div>
            </div>"""

new_content = content.replace(old_archive_table, new_archive_table)

with open(r'C:\GitHub\ai_pitch_agent\frontend\src\features\MarketingData.jsx', 'w') as f:
    f.write(new_content)

print('Replaced archive table with div-based structure')
print('New table-container and table-content divs should avoid the </tbody> parsing issue')