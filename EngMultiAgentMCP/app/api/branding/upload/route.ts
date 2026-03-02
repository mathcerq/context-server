import { NextRequest, NextResponse } from 'next/server';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import { getAccessTokenFromRequest, verifyAccessToken } from '@/lib/auth/jwt';

const UPLOAD_DIR = join(process.cwd(), 'public', 'uploads');

async function requireSession(request: Request): Promise<NextResponse | null> {
  const token = getAccessTokenFromRequest(request);
  if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  const payload = await verifyAccessToken(token);
  if (!payload) return NextResponse.json({ message: 'Invalid or expired session' }, { status: 401 });
  return null;
}

export async function POST(request: NextRequest) {
  const authError = await requireSession(request);
  if (authError) return authError;

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ message: 'No file provided' }, { status: 400 });
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const allowed = ['png', 'jpg', 'jpeg', 'svg', 'webp', 'ico'];
    if (!allowed.includes(ext)) {
      return NextResponse.json({ message: 'File type not allowed' }, { status: 400 });
    }

    if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

    const filename = `logo-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    writeFileSync(join(UPLOAD_DIR, filename), buffer);

    return NextResponse.json({ url: `/api/uploads/${filename}` });
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}
