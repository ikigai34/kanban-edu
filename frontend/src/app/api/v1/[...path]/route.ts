import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.INTERNAL_BACKEND_URL || 'http://127.0.0.1:8000';

async function proxy(req: NextRequest) {
  try {
    const targetUrl = `${BACKEND_URL}${req.nextUrl.pathname}${req.nextUrl.search}`;

    const headers = new Headers();
    const contentType = req.headers.get('content-type');
    if (contentType) headers.set('content-type', contentType);
    const auth = req.headers.get('authorization');
    if (auth) headers.set('authorization', auth);

    const hasBody = !['GET', 'HEAD', 'DELETE'].includes(req.method);
    const rawBody = hasBody ? await req.arrayBuffer() : undefined;
    const body = rawBody && rawBody.byteLength > 0 ? rawBody : undefined;

    const res = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      redirect: 'follow',
    });

    if (res.status === 204) {
      return new Response(null, { status: 204 });
    }

    const resHeaders = new Headers();
    const resContentType = res.headers.get('content-type');
    if (resContentType) resHeaders.set('content-type', resContentType);

    const resBody = await res.arrayBuffer();
    return new NextResponse(resBody, {
      status: res.status,
      headers: resHeaders,
    });
  } catch (err) {
    console.error('API proxy error:', err);
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Proxy error' },
      { status: 502 }
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
