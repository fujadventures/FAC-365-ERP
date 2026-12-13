import fs from 'fs';
import path from 'path';

export default function MarketingPage() {
  // Read the static HTML file
  const htmlPath = path.join(process.cwd(), 'public', 'marketing.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf-8');

  return (
    <html lang="en" data-type="software" data-radius="soft" data-ground="sand" data-buttons="arrow" data-motion>
      <head dangerouslySetInnerHTML={{ __html: htmlContent.split('<head>')[1].split('</head>')[0] }} />
      <body dangerouslySetInnerHTML={{ __html: htmlContent.split('<body>')[1].split('</body>')[0] }} />
    </html>
  );
}