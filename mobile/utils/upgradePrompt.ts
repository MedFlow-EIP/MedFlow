// Limite gratuite atteinte : propose l'écran des offres (F47).
import { appAlert } from './appAlert';

export function openPlans() {
  // Chargé à l'appel : les tests qui simulent la navigation n'ont pas à le fournir.
  const { navigationRef } = require('../navigationRef');
  if (navigationRef.isReady()) navigationRef.navigate('Plans');
}

/** ``beforeOpen`` ferme la feuille (Modal) qui masquerait l'écran des offres. */
export function offerPlans(message: string, beforeOpen?: () => void) {
  appAlert('Limite gratuite atteinte', message, [
    { text: 'Plus tard', style: 'cancel' },
    {
      text: 'Voir les offres',
      onPress: () => {
        beforeOpen?.();
        openPlans();
      },
    },
  ]);
}
