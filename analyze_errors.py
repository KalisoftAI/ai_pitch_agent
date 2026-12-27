import os
import re

# Search frontend for error patterns
frontend_dir = r'C:\GitHub\ai_pitch_agent\frontend\src'
results = []

for root, dirs, files in os.walk(frontend_dir):
    dirs.sort()
    for file in sorted(files):
        if file.endswith('.jsx') or file.endswith('.js'):
            filepath = os.path.join(root, file)
            try:
                with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
                    content = f.read()
                    lines = content.split('\n')
                    for i, line in enumerate(lines, 1):
                        lower = line.lower()
                        # Check for various error patterns
                        patterns_to_check = [
                            ('Request Failed', 'Request Failed'),
                            ('request failed', 'request failed'),
                            ('Failed to fetch', 'Failed to fetch'),
                            ('error during fetch', 'fetch error'),
                            ('fetch error', 'fetch error'),
                            ('Network error', 'network error'),
                            ('Error: ', 'Error'),
                            ('Error:', 'Error colon'),
                            ('Unable to', 'Unable to'),
                            ('failed', 'failed (lower)'),
                        ]
                        
                        for pattern_key, pattern_display in patterns_to_check:
                            if pattern_key in lower:
                                # Avoid duplicates - only add if this pattern not already recorded for this line
                                already = any(r[2] == i for r in results if r[0] == filepath and r[1] == i)
                                if not already:
                                    results.append((filepath, i, line.strip(), pattern_display))
                                break  # Only record first pattern per line
            except:
                pass

# Remove duplicates and sort
unique_results = []
seen = set()
for r in results:
    key = (r[0], r[1])  # file + line
    if key not in seen:
        seen.add(key)
        unique_results.append(r)

unique_results.sort(key=lambda x: (x[0], x[1]))

print(f'=== ERROR ANALYSIS RESULTS ===')
print(f'Total unique error locations: {len(unique_results)}')
print()

for filepath, line_num, line_text, pattern_display in unique_results:
    print(f'---')
    print(f'PATTERN: {pattern_display}')
    print(f'FILE: {filepath}')
    print(f'LINE {line_num}: {line_text}')
    print()

# Also check backend
print('\\n=== BACKEND SEARCH ===')
backend_dir = r'C:\GitHub\ai_pitch_agent\sales_fastapi'
backend_results = []

for root, dirs, files in os.walk(backend_dir):
    for file in files:
        if file.endswith('.py'):
            filepath = os.path.join(root, file)
            try:
                with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
                    content = f.read()
                    lines = content.split('\n')
                    for i, line in enumerate(lines, 1):
                        lower = line.lower()
                        if 'request failed' in lower or 'error' in lower and 'http' in lower:
                            # Only add if it's a notable error
                            if any(kw in lower for kw in ['failed', 'error', 'exception', 'timeout']):
                                already = any(r[0] == filepath and r[1] == i for r in backend_results)
                                if not already:
                                    backend_results.append((filepath, i, line.strip()))
            except:
                pass

# Print backend results (limited)
backend_unique = []
seen = set()
for r in backend_results:
    key = (r[0], r[1])
    if key not in seen:
        seen.add(key)
        backend_unique.append(r)

backend_unique.sort(key=lambda x: (x[0], x[1]))
print(f'\\nBackend files with error-related lines: {len(backend_unique)}')
for filepath, line_num, line_text in backend_unique[:15]:
    print(f'  {os.path.relpath(filepath, backend_dir)}:{line_num}: {line_text[:100]}')