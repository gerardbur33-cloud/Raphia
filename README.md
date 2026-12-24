# OpenRaphia

Assistant de bureau Electron multiplateforme, avec une interface sombre et futuriste, un widget flottant inspiré de l'orbe fourni et un chat accessible depuis ce widget. Le modèle d'IA tourne localement avec Ollama.

## Lancer l'application

Prérequis : Node.js 22.12 ou plus récent, npm et [Ollama](https://ollama.com/download) installé et lancé.

```sh
ollama pull qwen3-vl:4b
npm install
npm start
```

Ollama écoute par défaut sur `http://127.0.0.1:11434`. OpenRaphia utilise le modèle local `qwen3-vl:4b` par défaut; l'adresse et le nom du modèle se règlent dans les paramètres. Aucun compte, clé API ou service cloud n'est utilisé. L'application refuse les adresses de modèle qui ne pointent pas vers l'ordinateur local.

## Contrôle de l'ordinateur

Active « Accès ordinateur » dans le panneau latéral. L'agent peut alors demander une capture de l'écran principal et proposer un clic, la saisie de texte ou une touche de navigation autorisée. Chaque action nécessite une approbation distincte. Refuser une action interrompt la séquence. Les captures approuvées sont transmises au modèle Ollama local.

Le système d'exploitation peut demander des autorisations d'enregistrement d'écran ou d'accessibilité. OpenRaphia ne lance pas de commandes shell et ne peut pas contourner ces autorisations. L'application et son interface fonctionnent hors ligne; Ollama doit être lancé et le modèle téléchargé au préalable.

Fermer la fenêtre ou choisir « Réduire dans le widget » laisse l'orbe flottant sur le bureau. Clique sur l'orbe pour ouvrir le chat compact; clic droit pour réafficher l'application ou quitter.

## Vérifications

```sh
npm run check
npm test
```