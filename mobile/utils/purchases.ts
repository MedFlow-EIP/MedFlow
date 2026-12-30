// Achats in-app (F48) via RevenueCat, qui parle à StoreKit et à Play Billing.
// Sans clé publique (Expo Go, poste de dev), la boutique est simplement absente
// et le module natif n'est jamais chargé.
import { Platform } from 'react-native';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';
import type { PaidPlan } from './subscription';

const KEY =
  Platform.OS === 'ios'
    ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
    : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;

export const storeAvailable = !!KEY;

const sdk = () => require('react-native-purchases').default as typeof import('react-native-purchases').default;

let configured = false;

const hasPaidAccess = (info: CustomerInfo) => Object.keys(info.entitlements.active).length > 0;

/** À la connexion : les achats sont rattachés à l'uid Firebase. Renvoie true si
 * la boutique connaît déjà un abonnement actif pour ce compte. */
export async function identifyStoreUser(uid: string): Promise<boolean> {
  if (!KEY) return false;
  if (!configured) {
    sdk().configure({ apiKey: KEY, appUserID: uid });
    configured = true;
    return hasPaidAccess(await sdk().getCustomerInfo());
  }
  return hasPaidAccess((await sdk().logIn(uid)).customerInfo);
}

export async function forgetStoreUser(): Promise<void> {
  if (configured) await sdk().logOut();
}

/** Seul Premium s'achète dans l'app : le package mensuel de l'offre courante RevenueCat. */
export async function getStorePackages(): Promise<Partial<Record<PaidPlan, PurchasesPackage>>> {
  if (!configured) return {};
  const offering = (await sdk().getOfferings()).current;
  return { premium: offering?.monthly ?? undefined };
}

/** false si l'utilisateur a fermé la feuille de paiement. */
export async function purchase(pkg: PurchasesPackage): Promise<boolean> {
  try {
    await sdk().purchasePackage(pkg);
    return true;
  } catch (err: any) {
    if (err?.userCancelled) return false;
    throw err;
  }
}

/** true si un abonnement actif a été retrouvé. */
export async function restorePurchases(): Promise<boolean> {
  return hasPaidAccess(await sdk().restorePurchases());
}
