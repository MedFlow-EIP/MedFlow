import type { User } from 'firebase/auth';
import { API_URL } from '@/services/api';
import { getAuthHeaders } from './authHeaders';
import { fetchWithTimeout, readJsonOrThrow } from './network';

export type PaidPlan = 'premium' | 'university';
export type Plan = 'free' | PaidPlan;

export type Subscription = {
  plan: Plan;
  expires_at: string | null;
  store: string | null;
  /** Le serveur accepte les achats de démonstration (aucun paiement). */
  demo?: boolean;
  /** Plafonds IA sur 24 h de chaque offre. */
  limits: Record<Plan, { chat: number; process: number; case: number }>;
};

export async function fetchSubscription(user: User): Promise<Subscription> {
  const res = await fetchWithTimeout(`${API_URL}/api/subscription`, { headers: await getAuthHeaders(user) });
  return readJsonOrThrow<Subscription>(res, 'Impossible de charger les offres.');
}

/** Après un achat ou une restauration : le serveur revérifie auprès de la boutique. */
export async function syncSubscription(user: User): Promise<Subscription> {
  const res = await fetchWithTimeout(`${API_URL}/api/subscription/sync`, {
    method: 'POST',
    headers: await getAuthHeaders(user),
  });
  return readJsonOrThrow<Subscription>(res, 'Vérification de l’achat impossible.');
}

export async function demoPurchase(user: User, plan: Plan): Promise<Subscription> {
  const res = await fetchWithTimeout(`${API_URL}/api/subscription/demo`, {
    method: 'POST',
    headers: { ...(await getAuthHeaders(user)), 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan }),
  });
  return readJsonOrThrow<Subscription>(res, 'La démonstration a échoué.');
}
