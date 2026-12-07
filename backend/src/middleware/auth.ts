import { Request, Response, NextFunction } from 'express';
import { Pool } from 'pg';
import { getDB } from '../db/db';
import { verifySupabaseToken } from '../utils/token';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    auth_user_id: string | null;
    name: string;
    email: string;
    role: string;
    status: string;
    is_demo?: boolean;
  };
}

export function requireRole(allowedRoles: string[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const authMode = process.env.AUTH_MODE || 'demo';
      const isProduction = process.env.NODE_ENV === 'production';
      
      const userIdHeader = req.headers['x-user-id'] as string;
      const userRoleHeader = req.headers['x-user-role'] as string;
      const authHeader = req.headers['authorization'];

      // Safety check: Block spoofing/direct headers in real auth mode or in production
      if (isProduction || authMode === 'real') {
        if (userIdHeader || userRoleHeader) {
          return res.status(403).json({ error: 'Direct simulated authentication headers (spoofing) are blocked in production/real mode.' });
        }
      }

      const pool = await getDB();

      // DEMO Mode (Only in development/testing)
      if (authMode === 'demo' && !isProduction) {
        let user;

        if (authHeader && authHeader.startsWith('Bearer ')) {
          // If bearer token is provided in demo mode, verify it
          const token = authHeader.substring(7);
          const decoded = await verifySupabaseToken(token);
          if (decoded && decoded.sub) {
            let userQuery = await pool.query(
              'SELECT id, auth_user_id, name, email, role, status, is_demo FROM users WHERE auth_user_id = $1',
              [decoded.sub]
            );
            if (userQuery.rows.length === 0 && decoded.email) {
              const emailLookup = await pool.query(
                'SELECT id, auth_user_id, name, email, role, status, is_demo FROM users WHERE LOWER(email) = LOWER($1)',
                [decoded.email]
              );
              if (emailLookup.rows.length > 0) {
                const existingUser = emailLookup.rows[0];
                if (!existingUser.auth_user_id) {
                  await pool.query('UPDATE users SET auth_user_id = $1 WHERE id = $2', [decoded.sub, existingUser.id]).catch(() => {});
                  existingUser.auth_user_id = decoded.sub;
                }
                userQuery = { rows: [existingUser] } as any;
              }
            }
            if (userQuery.rows.length > 0) {
              user = userQuery.rows[0];
            } else {
              return res.status(403).json({ error: 'User profile does not exist in NORQVA.' });
            }
          } else {
            return res.status(401).json({ error: 'Session expired or invalid token.' });
          }
        }

        if (!user && userIdHeader) {
          const userQuery = await pool.query('SELECT id, auth_user_id, name, email, role, status, is_demo FROM users WHERE id = $1', [userIdHeader]);
          if (userQuery.rows.length > 0) {
            user = userQuery.rows[0];
          }
        }

        if (!user && userRoleHeader) {
          const roleQuery = await pool.query('SELECT id, auth_user_id, name, email, role, status, is_demo FROM users WHERE role = $1 LIMIT 1', [userRoleHeader]);
          if (roleQuery.rows.length > 0) {
            user = roleQuery.rows[0];
          } else {
            // Fallback mock user for roles
            user = {
              id: '00000000-0000-0000-0000-000000000000',
              auth_user_id: '00000000-0000-0000-0000-000000000000',
              name: `Mock ${userRoleHeader} User`,
              email: `${userRoleHeader.toLowerCase()}@mock.norqva.com`,
              role: userRoleHeader,
              status: 'ACTIVE',
              is_demo: true
            };
          }
        }

        if (!user) {
          return res.status(401).json({ error: 'Authentication required. Active session token or demo role header is missing.' });
        }

        if (user.status !== 'ACTIVE') {
          return res.status(403).json({ error: 'User account is inactive.' });
        }

        req.user = user;
      } else {
        // REAL Mode (Supabase Auth verified JWT)
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
          return res.status(401).json({ error: 'Authentication token required.' });
        }

        const token = authHeader.substring(7);
        const decoded = await verifySupabaseToken(token);
        
        if (!decoded || !decoded.sub) {
          return res.status(401).json({ error: 'Session expired or invalid token.' });
        }

        // 1. Query profile from database by auth_user_id
        let userQuery = await pool.query(
          'SELECT id, auth_user_id, name, email, role, status, is_demo FROM users WHERE auth_user_id = $1',
          [decoded.sub]
        );

        // 2. Safe Fallback by Email for PRE-PROVISIONED users only (Linking auth_user_id)
        if (userQuery.rows.length === 0 && decoded.email) {
          const emailLookup = await pool.query(
            'SELECT id, auth_user_id, name, email, role, status, is_demo FROM users WHERE LOWER(email) = LOWER($1)',
            [decoded.email]
          );
          if (emailLookup.rows.length > 0) {
            const existingUser = emailLookup.rows[0];
            if (!existingUser.auth_user_id) {
              await pool.query('UPDATE users SET auth_user_id = $1 WHERE id = $2', [decoded.sub, existingUser.id]).catch(() => {});
              existingUser.auth_user_id = decoded.sub;
            }
            userQuery = { rows: [existingUser] } as any;
          }
        }

        // 3. Reject unprovisioned users (FAIL-CLOSED)
        if (userQuery.rows.length === 0) {
          return res.status(403).json({ error: 'User profile does not exist in NORQVA.' });
        }

        const user = userQuery.rows[0];

        // 4. Validate user status
        if (user.status !== 'ACTIVE') {
          return res.status(403).json({ error: 'User account is inactive.' });
        }

        req.user = user;
      }

      // Check RBAC permissions
      const userRole = req.user?.role;
      if (!userRole) {
        return res.status(403).json({ error: 'User has no assigned role.' });
      }

      if (userRole === 'ADMIN') {
        return next();
      }

      if (allowedRoles.includes(userRole)) {
        return next();
      }

      return res.status(403).json({ error: `Forbidden: Role '${userRole}' has insufficient privileges.` });
    } catch (err) {
      console.error('Auth middleware validation error:', err);
      return res.status(500).json({ error: 'Internal server authorization check failed.' });
    }
  };
}

/**
 * NORQVA-0164: rota pública que também reconhece a sessão da equipe. A credencial (Authorization ou,
 * só fora de produção, cabeçalhos x-user-*) é validada por requireRole. Válida e com o perfil exigido:
 * req.user preenchido. Ausente, inválida, vencida ou sem o perfil: segue como VISITANTE (req.user vazio),
 * que é o caminho com menos permissão. Assim o checkout de quem está logado no painel nunca quebra, e o
 * handler decide pelo req.user validado no backend, não pela simples presença de um cabeçalho.
 */
export function optionalStaffSession(allowedRoles: string[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    req.user = undefined;
    // cabeçalhos simulados (x-user-*) só existem no modo de demonstração fora de produção; no resto, nem entram
    const demoHeaders = (process.env.AUTH_MODE || 'demo') === 'demo' && process.env.NODE_ENV !== 'production';
    if (!demoHeaders) {
      delete req.headers['x-user-id'];
      delete req.headers['x-user-role'];
    }
    const hasCredential = !!(req.headers['authorization'] || req.headers['x-user-id'] || req.headers['x-user-role']);
    if (!hasCredential) return next();
    let done = false;
    const asVisitor = () => {
      if (done) return;
      done = true;
      req.user = undefined;
      next();
    };
    // requireRole responde recusas com res.status(..).json(..): aqui a recusa vira "visitante".
    const refuse = { status: () => ({ json: () => asVisitor() }) } as unknown as Response;
    try {
      await requireRole(allowedRoles)(req, refuse, () => {
        if (done) return;
        done = true;
        next();
      });
    } catch {
      asVisitor();
    }
  };
}

export function requireRoleOrCheckoutToken(allowedRoles: string[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers['authorization'];
    const userIdHeader = req.headers['x-user-id'];
    const userRoleHeader = req.headers['x-user-role'];
    const checkoutToken = req.headers['x-checkout-token'];

    // If checkout token is provided and no direct RBAC auth headers are supplied, delegate authorization to token verification in handler
    if (checkoutToken && !authHeader && !userIdHeader && !userRoleHeader) {
      return next();
    }

    return requireRole(allowedRoles)(req, res, next);
  };
}

