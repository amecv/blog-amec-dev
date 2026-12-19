import { Hono } from 'hono';
import { Env, HttpError } from './types';
import { apiRoutes } from './routes/api';
import { adminRoutes } from './routes/admin';
import { publicRoutes } from './routes/public';

const app = new Hono<{ Bindings: Env }>();

app.onError((err, c) => {
  const isApi = new URL(c.req.url).pathname.startsWith('/api/');

  if (err instanceof HttpError) {
    if (isApi) {
      return c.json({ error: err.message, code: err.code }, err.status as 400);
    }
    return c.text(err.message, err.status as 400);
  }

  console.error('Unhandled error:', err);
  if (isApi) {
    return c.json({ error: 'Internal server error', code: 'internal_error' }, 500);
  }
  return c.text('Internal Server Error', 500);
});

app.route('/api', apiRoutes);
app.route('/admin', adminRoutes);
app.route('/', publicRoutes);

export default app;
