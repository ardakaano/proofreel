export const metadata = {
  title: 'Kiln',
  description: 'A tiny Next.js export used to try proofreel.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'Georgia, serif', margin: 0, background: '#f4efe6', color: '#1d1914' }}>
        <header style={{ padding: '20px 24px', display: 'flex', gap: 16 }}>
          <a href="/" style={{ color: 'inherit', fontWeight: 700, textDecoration: 'none' }}>Kiln</a>
          <a href="/about/" style={{ color: 'inherit' }}>About</a>
        </header>
        {children}
      </body>
    </html>
  );
}
