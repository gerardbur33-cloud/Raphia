# OpenRaphia

Assistant de bureau Electron multiplateforme, avec une interface sombre et futuriste, un widget flottant inspiré de l'orbe fourni et un chat accessible depuis ce widget. Le modèle d'IA tourne localement avec Ollama.

## Lancer l'application

Prérequis : Node.js 22.12 ou plus récent, npm et [Ollama](https://ollama.com/download) installé et lancé.

```sh
ollama pull qwen3:1.7b
npm install
npm start
```

Ollama écoute par défaut sur `http://127.0.0.1:11434`. Configure l'adresse et le nom du modèle dans les paramètres. Aucun compte, clé API ou service d'inférence cloud n'est utilisé. L'application refuse les adresses de modèle qui ne pointent pas vers l'ordinateur local.

## Contrôle de l'ordinateur

Active « Accès ordinateur » dans le panneau latéral. L'agent peut alors demander une capture de l'écran principal et proposer un clic, la saisie de texte ou une touche de navigation autorisée. Chaque action nécessite une approbation distincte. Refuser une action interrompt la séquence. Les captures approuvées sont transmises au modèle Ollama local.

Le système d'exploitation peut demander des autorisations d'enregistrement d'écran ou d'accessibilité. OpenRaphia ne lance pas de commandes shell et ne peut pas contourner ces autorisations.

### Réveil vocal local

Active « Réveil vocal local » dans le panneau latéral ou avec le bouton microphone de l'île. Après autorisation explicite du microphone, dis « Raphia », puis ta demande. La reconnaissance vocale exige la fonctionnalité de reconnaissance locale de Chromium et son modèle français hors ligne; si elle n'est pas disponible, OpenRaphia l'indique et n'utilise jamais de dictée cloud. Au premier usage, Chromium peut proposer d'installer son modèle français local. L'audio n'est pas transmis au modèle Ollama.

L'activation du microphone est mémorisée : au prochain démarrage, l'île réapparaît et l'écoute locale reprend. Désactive-la avec le bouton microphone ou les paramètres pour arrêter l'écoute.

### Île dynamique

Fermer la fenêtre ou choisir « Réduire dans le widget » laisse l'île flottante en haut au centre de l'écran. Clique sur l'orbe pour ouvrir le chat; le clic droit propose de réafficher l'application ou de quitter.

L'application et l'inférence Ollama n'ont pas besoin d'un service cloud. Le premier téléchargement du modèle Ollama et, si nécessaire, du modèle vocal Chromium demande une connexion Internet; les deux modèles travaillent ensuite localement.

## Vérifications

```sh
npm run check
npm test
```
