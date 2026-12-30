import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { PlansScreen } from '../PlansScreen';
import { fetchSubscription } from '../../../utils/subscription';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, []),
}));
jest.mock('../../../firebaseConfig', () => ({ auth: { currentUser: { uid: 'u1' } } }));
jest.mock('../../../theme/ThemeContext', () => ({
  useTheme: () => ({ colors: require('../../../theme/colors').lightColors, isDark: false }),
}));
jest.mock('../../../utils/subscription', () => ({ fetchSubscription: jest.fn(), syncSubscription: jest.fn() }));

const limits = {
  free: { chat: 15, process: 3, case: 3 },
  premium: { chat: 60, process: 10, case: 15 },
  university: { chat: 60, process: 10, case: 15 },
};

const mockPlan = (plan: 'free' | 'premium') =>
  (fetchSubscription as jest.Mock).mockResolvedValue({ plan, expires_at: null, store: null, limits });

describe('PlansScreen', () => {
  it('affiche les trois offres, leurs prix et leurs limites', async () => {
    mockPlan('free');
    const screen = render(<PlansScreen />);
    await waitFor(() => screen.getByText('Gratuit'));
    expect(screen.getByText('3,99 €')).toBeTruthy();
    expect(screen.getByText('Sur demande')).toBeTruthy();
    expect(screen.getByText('Demander un devis')).toBeTruthy();
    expect(screen.getByText('15 messages à l’assistant par jour')).toBeTruthy();
    // Sans clé de boutique, aucun achat n'est proposé.
    expect(screen.getAllByText('Bientôt disponible')).toHaveLength(1);
  });

  it('propose de gérer l’abonnement plutôt que d’en acheter un second', async () => {
    mockPlan('premium');
    const screen = render(<PlansScreen />);
    await waitFor(() => screen.getByText('Gérer mon abonnement'));
    expect(screen.queryByText('Bientôt disponible')).toBeNull();
  });
});
