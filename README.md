# OpenRaphia

Assistant de bureau Electron multiplateforme, avec une interface sombre et futuriste, un widget flottant inspiré de l'orbe fourni et un chat accessible depuis ce widget. Choisis Ollama local ou un endpoint d'API compatible OpenAI.

## Lancer l'application

Prérequis : Node.js 22.12 ou plus récent et npm. Ollama est nécessaire uniquement pour le mode local.

```sh
ollama pull qwen3:1.7b
npm install
npm start
```

Ollama écoute par défaut sur `http://127.0.0.1:11434`. Configure le fournisseur et le modèle dans les paramètres. Le mode local reste sélectionné par défaut et n'accepte que des adresses loopback.

### Utiliser une API

Dans les paramètres, sélectionne **API compatible OpenAI**, indique l'URL de base du fournisseur (par exemple `https://api.openai.com/v1`) et le nom du modèle pris en charge par ce service. Les endpoints distants doivent utiliser HTTPS; les endpoints locaux peuvent utiliser HTTP. Saisis la clé si le fournisseur l'exige. Elle est conservée uniquement en mémoire pendant l'exécution et devra être ressaisie après avoir quitté l'application; elle n'est jamais écrite dans les paramètres sur disque.

Avant d'enregistrer le mode API, confirme l'avertissement de confidentialité : les messages et les captures d'écran explicitement approuvées seront envoyés au fournisseur sélectionné et soumis à ses conditions. Le mode API n'est pas privé/local comme Ollama. Aucune télémétrie supplémentaire n'est ajoutée.

## Contrôle de l'ordinateur

Active « Accès ordinateur » dans le panneau latéral. L'agent peut alors demander une capture de l'écran principal et proposer un clic, la saisie de texte ou une touche de navigation autorisée. Chaque action nécessite une approbation distincte. Refuser une action interrompt la séquence. Les captures approuvées sont envoyées au fournisseur configuré (Ollama local ou API); en mode API, l'avertissement et le consentement s'appliquent également aux captures.

Le système d'exploitation peut demander des autorisations d'enregistrement d'écran ou d'accessibilité. OpenRaphia ne lance pas de commandes shell et ne peut pas contourner ces autorisations.

### Réveil vocal local

Le réveil « Raphia » utilise le moteur de reconnaissance vocale locale de Chromium. Ce modèle est **distinct du modèle Ollama** : `ollama pull` ne l'installe pas et l'audio n'est pas envoyé à Ollama.

1. Connecte temporairement l'ordinateur à Internet pour le premier téléchargement du modèle vocal français.
2. Dans OpenRaphia, active **Réveil vocal local**. Autorise le microphone si le système le demande.
3. Si Chromium propose d'installer son modèle français hors ligne, accepte et attends la fin du téléchargement. L'installation est déclenchée par l'application; il n'y a pas de commande Ollama à exécuter.
4. Une fois l'état d'écoute affiché, dis « Raphia », puis formule ta demande. Après le téléchargement, la reconnaissance s'effectue sur l'appareil sans envoyer l'audio à un service distant.

Si l'option indique que la reconnaissance locale ou le modèle français est indisponible, cette version d'Electron/Chromium ou cette plateforme ne fournit pas le moteur requis. Vérifie que l'application est à jour, que le microphone est autorisé et réessaie avec Internet disponible pour l'installation initiale. Si l'erreur persiste, cette fonctionnalité n'est pas prise en charge dans cet environnement; OpenRaphia ne bascule pas vers la reconnaissance cloud.

L'activation du microphone est mémorisée : au prochain démarrage, l'île réapparaît et l'écoute locale reprend. Désactive-la avec le bouton microphone ou les paramètres pour arrêter l'écoute.

### Voix des réponses (synthèse vocale)

Le bouton haut-parleur de l'île active la lecture des réponses avec une voix installée sur le système. Cette voix est indépendante du modèle de reconnaissance vocale et du modèle Ollama; OpenRaphia ne télécharge pas de voix et n'utilise pas de voix distante. Les voix annoncées comme locales par le système sont les seules proposées, en privilégiant le français.

Pour installer ou vérifier une voix française, utilise les paramètres vocaux du système d'exploitation :

- **Windows** : Paramètres → Heure et langue → Langue et région → options de la langue française → installe les composants de synthèse vocale, s'ils sont proposés.
- **macOS** : Réglages Système → Accessibilité → Contenu énoncé (ou Lire et énoncer) → Voix système → gère/télécharge une voix française.
- **Linux** : installe et configure un moteur de synthèse vocale local et une voix française fournis par ta distribution; leur disponibilité varie selon l'environnement de bureau.

Après l'installation, redémarre OpenRaphia si la nouvelle voix n'apparaît pas. Sans voix locale compatible, la lecture reste indisponible et aucune voix en ligne n'est utilisée.

### Île dynamique

Fermer la fenêtre ou choisir « Réduire dans le widget » laisse l'île flottante en haut au centre de l'écran. Clique sur l'orbe pour ouvrir le chat; le clic droit propose de réafficher l'application ou de quitter.

En mode Ollama, l'inférence se fait sur l'appareil. Le mode API transmet les demandes au fournisseur choisi. Le premier téléchargement du modèle Ollama et, si nécessaire, du modèle vocal Chromium demande une connexion Internet; ces modèles travaillent ensuite localement.

## Vérifications

```sh
npm run check
npm test
```
