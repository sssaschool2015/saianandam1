import QRCode from 'qrcode';
import { EVENT_DEFAULTS, PublicPassRecord, formatPhoneDisplay } from '../shared/registration';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) {
    let finalLine = current;
    while (ctx.measureText(finalLine).width > maxWidth && finalLine.length > 3) {
      finalLine = finalLine.slice(0, -4) + '...';
    }
    lines.push(finalLine);
  }
  return lines.slice(0, maxLines);
}

/**
 * Render the charming official pass card onto a high-resolution 1200x760 Canvas
 * and trigger a PNG download.
 */
export async function downloadPassAsPng(
  pass: PublicPassRecord,
  logoUrl: string,
  venueLabel: string,
): Promise<void> {
  const width = 1200;
  const height = 760;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');

  // Load images & QR code in parallel
  const qrDataUrl = await QRCode.toDataURL(
    `PASS:${pass.passId}|${pass.studentName}|${pass.parentName}`,
    {
      width: 240,
      margin: 1,
      color: { dark: '#241911', light: '#FFFFFF' },
    },
  );
  const [logoImg, photoImg, qrImg] = await Promise.all([
    loadImage(logoUrl),
    loadImage(pass.photoUrl),
    loadImage(qrDataUrl),
  ]);

  // Outer warm cream cardstock background
  ctx.fillStyle = '#FFFCF7';
  ctx.fillRect(0, 0, width, height);

  // Subtle top cream header wash
  const headerGrad = ctx.createLinearGradient(0, 0, width, 195);
  headerGrad.addColorStop(0, '#FDF5E6');
  headerGrad.addColorStop(0.5, '#FFFBF2');
  headerGrad.addColorStop(1, '#FDF5E6');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, width, 195);

  // Outer card frame border (antique gold + royal maroon inner hairline)
  ctx.save();
  drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 24);
  ctx.clip();

  // Bottom royal maroon official pass banner
  const bannerHeight = 82;
  ctx.fillStyle = '#7A1F2B';
  ctx.fillRect(20, height - 20 - bannerHeight, width - 40, bannerHeight);
  ctx.fillStyle = '#C6963D';
  ctx.fillRect(20, height - 20 - bannerHeight, width - 40, 4);

  // Banner title
  ctx.fillStyle = '#FFF8EC';
  ctx.font = '600 28px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    EVENT_DEFAULTS.passBannerTitle,
    width / 2,
    height - 20 - bannerHeight / 2 + 2,
  );
  ctx.restore();

  // Outer frame stroke
  drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 24);
  ctx.strokeStyle = '#C6963D';
  ctx.lineWidth = 3;
  ctx.stroke();

  drawRoundedRect(ctx, 30, 30, width - 60, height - 60, 18);
  ctx.strokeStyle = 'rgba(122, 31, 43, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top-left school logo emblem
  const logoCx = 122;
  const logoCy = 112;
  const logoRadius = 60;
  ctx.save();
  ctx.beginPath();
  ctx.arc(logoCx, logoCy, logoRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#C6963D';
  ctx.stroke();
  ctx.clip();
  if (logoImg) {
    const drawRadius = logoRadius * 1.34;
    ctx.drawImage(logoImg, logoCx - drawRadius, logoCy - drawRadius, drawRadius * 2, drawRadius * 2);
  }
  ctx.restore();

  // Center hostel header text
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7A1F2B';
  ctx.font = '600 18px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(EVENT_DEFAULTS.schoolName, width / 2, 74);

  ctx.fillStyle = '#241911';
  ctx.font = '700 40px Georgia, "Times New Roman", serif';
  ctx.fillText(EVENT_DEFAULTS.hostelName, width / 2, 120);

  ctx.fillStyle = '#B45309';
  ctx.font = '600 19px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(`${EVENT_DEFAULTS.eventTitle}  ·  ${venueLabel}`, width / 2, 158);

  // Top-right Pass ID
  ctx.textAlign = 'right';
  ctx.fillStyle = '#665345';
  ctx.font = '500 14px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Official Pass No.', width - 64, 92);
  ctx.fillStyle = '#7A1F2B';
  ctx.font = '700 22px ui-monospace, Menlo, monospace';
  ctx.fillText(pass.passId, width - 64, 124);

  // Decorative horizontal divider line with diamond ornament
  const lineY = 198;
  ctx.strokeStyle = '#C6963D';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(64, lineY);
  ctx.lineTo(width / 2 - 28, lineY);
  ctx.moveTo(width / 2 + 28, lineY);
  ctx.lineTo(width - 64, lineY);
  ctx.stroke();

  ctx.fillStyle = '#7A1F2B';
  ctx.save();
  ctx.translate(width / 2, lineY);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-7, -7, 14, 14);
  ctx.restore();

  // Middle left: Parent & Student details
  const leftX = 72;
  const maxDetailW = 680;
  ctx.textAlign = 'left';

  const drawField = (label: string, value: string, y: number, isLarge = false, maxLines = 1) => {
    ctx.fillStyle = '#8A715A';
    ctx.font = '600 15px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(label, leftX, y);

    ctx.fillStyle = '#241911';
    ctx.font = isLarge
      ? '700 30px Georgia, "Times New Roman", serif'
      : '600 22px "Plus Jakarta Sans", Arial, sans-serif';
    const lines = wrapText(ctx, value, maxDetailW, maxLines);
    lines.forEach((line, idx) => {
      ctx.fillText(line, leftX, y + (isLarge ? 32 : 28) + idx * 28);
    });
  };

  drawField("Parent's Name", pass.parentName, 250, true, 1);
  drawField("Student's Name", pass.studentName, 336, true, 1);
  drawField('Phone Number', formatPhoneDisplay(pass.phoneNumber), 422, false, 1);
  drawField('Address', pass.address, 496, false, 2);

  if (pass.dishNote) {
    ctx.fillStyle = '#8A715A';
    ctx.font = '600 14px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText('Signature Dish', leftX, 588);
    ctx.fillStyle = '#7A1F2B';
    ctx.font = '600 19px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(wrapText(ctx, pass.dishNote, 470, 1)[0] || '', leftX, 616);
  } else {
    ctx.fillStyle = '#8A715A';
    ctx.font = '600 14px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText('Registered Email', leftX, 588);
    ctx.fillStyle = '#241911';
    ctx.font = '500 18px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(wrapText(ctx, pass.email, 470, 1)[0] || '', leftX, 616);
  }

  // Right side: Parent Pass Photo frame
  const photoW = 290;
  const photoH = 330;
  const photoX = width - 72 - photoW;
  const photoY = 236;

  ctx.save();
  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 16);
  ctx.fillStyle = '#F7F0E3';
  ctx.fill();
  ctx.clip();
  if (photoImg) {
    const scale = Math.max(photoW / photoImg.width, photoH / photoImg.height);
    const dw = photoImg.width * scale;
    const dh = photoImg.height * scale;
    const dx = photoX + (photoW - dw) / 2;
    const dy = photoY + (photoH - dh) / 2;
    ctx.drawImage(photoImg, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = '#7A1F2B';
    ctx.font = '600 20px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Pass Photo', photoX + photoW / 2, photoY + photoH / 2);
  }
  ctx.restore();

  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 16);
  ctx.strokeStyle = '#C6963D';
  ctx.lineWidth = 3;
  ctx.stroke();

  // QR code cleanly tucked below photo
  const qrSize = 70;
  const qrX = photoX + photoW - qrSize;
  const qrY = photoY + photoH + 14;
  if (qrImg) {
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#665345';
  ctx.font = '500 13px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Scan at Hostel Desk', qrX - 14, qrY + 30);
  ctx.fillStyle = '#241911';
  ctx.font = '600 14px ui-monospace, Menlo, monospace';
  ctx.fillText(pass.passId, qrX - 14, qrY + 52);

  // Trigger download
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `${pass.passId}-Food-Competition-Pass.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
