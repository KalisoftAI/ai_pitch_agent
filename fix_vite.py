import re

with open(r'C:\GitHub\ai_pitch_agent\frontend\vite.config.js', 'r') as f:
    content = f.read()

# Add jsxRuntime option to the react plugin
new_content = content.replace(
    'plugins: [react()],',
    'plugins: [react({ jsxRuntime: "classic" })],'
)

with open(r'C:\GitHub\ai_pitch_agent\frontend\vite.config.js', 'w') as f:
    f.write(new_content)
print('Updated vite.config.js with jsxRuntime: classic')