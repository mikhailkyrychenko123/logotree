export const SHEET_LOGO_NAMES = [
  'IBM', 'AT&T', 'Pepsi', 'Coca-Cola', 'Shell', 'Ford',
  'Chevrolet', 'BMW', 'UPS', 'Walt Disney', 'NBC', 'LEGO',
  'NFL', "McDonald's", "Dunkin'", 'IKEA', 'Burger King', 'BBC',
  'NASA', 'Walmart', 'Doritos', 'Nike', 'Subway', 'Mastercard',
  'GAP', 'Starbucks', 'Microsoft', 'Apple', 'Amazon', 'Google'
] as const;

export const GENERATED_BRANDS = [
  'Adobe', 'Oracle', 'Salesforce', 'SAP', 'Uber', 'Lyft', 'Airbnb', 'Netflix', 'Spotify', 'TikTok',
  'Snapchat', 'Discord', 'Twitch', 'Zoom', 'Slack', 'Dropbox', 'Atlassian', 'GitHub', 'GitLab', 'OpenAI',
  'Meta', 'Intel', 'AMD', 'NVIDIA', 'Lenovo', 'Dell', 'HP', 'Sony', 'Panasonic', 'LG',
  'Huawei', 'Xiaomi', 'OnePlus', 'Oppo', 'ASUS', 'Acer', 'Canon', 'Nikon', 'Logitech', 'Razer',
  'Stripe', 'PayPal', 'Visa', 'American Express', 'Wells Fargo', 'JPMorgan', 'Citibank', 'HSBC', 'Barclays', 'DHL',
  'FedEx', 'USPS', 'Maersk', 'Boeing', 'Airbus', 'Toyota', 'Honda', 'Nissan', 'Mazda', 'Mercedes-Benz',
  'Volkswagen', 'Audi', 'Tesla', 'Porsche', 'Ferrari', 'Puma', 'Reebok', 'New Balance', 'Under Armour', 'Uniqlo',
  'Zara', 'H&M', "Levi's", 'Lululemon', 'Patagonia', 'Sephora', "L'Oréal", 'Nivea', 'Dove', 'Colgate',
  'Nestlé', 'Red Bull', 'Monster Energy', 'Sprite', 'Fanta', 'Pringles', 'KFC', 'Taco Bell', "Domino's", 'Pizza Hut',
  'Chipotle', 'Shake Shack', 'Marriott', 'Hilton', 'Booking.com', 'DoorDash', 'Coinbase', 'Reddit', 'Pinterest', 'Etsy'
] as const;

export const STRESS_LOGO_TOTAL = SHEET_LOGO_NAMES.length + GENERATED_BRANDS.length;

type StressLogoCanvas = { id: string; name: string; canvas: HTMLCanvasElement; stress: true };

const PALETTE = [
  ['#e53935', '#283593'], ['#00897b', '#ff8f00'], ['#5e35b1', '#00acc1'], ['#d81b60', '#3949ab'],
  ['#2e7d32', '#f4511e'], ['#1565c0', '#f9a825'], ['#6d4c41', '#00838f'], ['#c62828', '#7b1fa2'],
  ['#0277bd', '#ef6c00'], ['#558b2f', '#ad1457'], ['#4527a0', '#00897b'], ['#37474f', '#d84315']
];

function xml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!);
}

function icon(index: number, primary: string, secondary: string, initial: string): string {
  switch (index % 12) {
    case 0: return `<circle cx="42" cy="42" r="34" fill="${primary}"/><text x="42" y="54" text-anchor="middle" font-size="36" font-weight="800" fill="#fff">${initial}</text>`;
    case 1: return `<path d="M8 58 25 18h13L21 58Zm23 0 17-40h13L44 58Zm23 0 17-40h13L67 58Z" fill="${primary}"/><path d="M19 65h68" stroke="${secondary}" stroke-width="6" stroke-linecap="round"/>`;
    case 2: return `<path d="M42 4 80 42 42 80 4 42Z" fill="${primary}"/><path d="m42 19 23 23-23 23-23-23Z" fill="${secondary}"/>`;
    case 3: return `<path d="M15 69C18 23 47 7 77 12 73 47 55 72 15 69Z" fill="${primary}"/><path d="M20 68 64 24" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="71" cy="66" r="10" fill="${secondary}"/>`;
    case 4: return `<path d="M42 4 77 17v25c0 20-15 32-35 40C22 74 7 62 7 42V17Z" fill="${primary}"/><path d="m24 43 12 12 25-28" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 5: return `<circle cx="25" cy="26" r="17" fill="${primary}"/><circle cx="58" cy="24" r="17" fill="${secondary}"/><circle cx="42" cy="56" r="19" fill="${primary}"/><circle cx="42" cy="56" r="8" fill="#fff" opacity=".85"/>`;
    case 6: return `<path d="M5 68 32 26l15 19L63 18l22 50Z" fill="${primary}"/><path d="m20 68 20-26 16 19 10-12 13 19Z" fill="${secondary}"/>`;
    case 7: return `<path d="M13 64 42 8l10 33 21-18-20 49-9-31Z" fill="${primary}"/><path d="m26 69 49-47" stroke="${secondary}" stroke-width="5" stroke-linecap="round"/>`;
    case 8: return `<rect x="8" y="8" width="31" height="31" rx="8" fill="${primary}"/><rect x="45" y="8" width="31" height="31" rx="8" fill="${secondary}"/><rect x="8" y="45" width="31" height="31" rx="8" fill="${secondary}"/><rect x="45" y="45" width="31" height="31" rx="8" fill="${primary}"/>`;
    case 9: return `<path d="M8 14h68v13H8Zm0 22h52v13H8Zm0 22h37v13H8Z" fill="${primary}"/><circle cx="72" cy="66" r="8" fill="${secondary}"/>`;
    case 10: return `<ellipse cx="42" cy="42" rx="35" ry="17" transform="rotate(-28 42 42)" fill="none" stroke="${primary}" stroke-width="8"/><circle cx="42" cy="42" r="11" fill="${secondary}"/>`;
    default: return `<path d="M42 4 77 24v36L42 80 7 60V24Z" fill="${primary}"/><circle cx="42" cy="42" r="18" fill="${secondary}"/><circle cx="42" cy="42" r="7" fill="#fff"/>`;
  }
}

function svgForBrand(name: string, index: number): string {
  const [primary, secondary] = PALETTE[index % PALETTE.length];
  const label = name.length > 17 ? name.slice(0, 16) + '…' : name;
  const fontSize = label.length > 14 ? 21 : label.length > 10 ? 25 : label.length > 7 ? 30 : 36;
  const weight = index % 3 === 0 ? 800 : index % 3 === 1 ? 700 : 600;
  const italic = index % 7 === 0 ? ' font-style="italic"' : '';
  const initial = xml(name.replace(/[^a-z0-9]/gi, '').slice(0, 1).toUpperCase() || '•');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 240"><rect width="360" height="240" fill="#fff"/><g transform="translate(24 80)">${icon(index, primary, secondary, initial)}</g><text x="119" y="130" font-family="Arial,Helvetica,sans-serif" font-size="${fontSize}" font-weight="${weight}"${italic} fill="${primary}">${xml(label)}</text><path d="M120 149h${Math.min(208, label.length * 10)}" stroke="${secondary}" stroke-width="5" stroke-linecap="round"/></svg>`;
}

function svgCanvas(svg: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 360;
      canvas.height = 240;
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas);
    };
    image.onerror = reject;
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

async function cropContactSheet(): Promise<StressLogoCanvas[]> {
  const image = new Image();
  image.src = '/phaser2/test-logo-sheet.png';
  await image.decode();
  const cellWidth = image.naturalWidth / 6;
  const cellHeight = image.naturalHeight / 5;
  return Promise.all(SHEET_LOGO_NAMES.map((name, index) => {
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 240;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const sourceX = index % 6 * cellWidth;
    const sourceY = Math.floor(index / 6) * cellHeight;
    context.drawImage(image, sourceX + 2, sourceY + 2, cellWidth - 4, cellHeight - 4, 24, 9, 312, 222);
    return { id: `demo-stress-sheet-${index}`, name, canvas, stress: true as const };
  }));
}

export async function createStressLogoCanvases(): Promise<StressLogoCanvas[]> {
  const fromSheet = await cropContactSheet();
  const generated: StressLogoCanvas[] = [];
  for (let start = 0; start < GENERATED_BRANDS.length; start += 10) {
    const chunk = await Promise.all(GENERATED_BRANDS.slice(start, start + 10).map(async (name, offset) => {
      const index = start + offset;
      return { id: `demo-stress-generated-${index}`, name, canvas: await svgCanvas(svgForBrand(name, index)), stress: true as const };
    }));
    generated.push(...chunk);
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  }
  return [...fromSheet, ...generated];
}
