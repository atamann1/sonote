# Sonote

**Sonote** est une application web responsive (téléphone et ordinateur) conçue pour enregistrer ou importer des notes vocales, les retranscrire fidèlement en texte et générer automatiquement un résumé structuré.

## Fonctionnalités principales

- **Enregistrement vocal & import audio** : Enregistrez directement depuis votre microphone avec visualisation du signal audio en temps réel (pause, reprise, annulation) ou importez des fichiers audio (`MP3`, `M4A`, `WAV`, `WebM`, `OGG` jusqu'à 25 Mo).
- **Retranscription & résumé automatique rapide** : Obtenez la transcription complète ainsi qu’un titre, une catégorie, les points clés et une liste d’actions à suivre cochables.
- **Formats de résumé personnalisables** : Synthèse courte, résumé détaillé, plan d’action ou brouillon d’e-mail, régénérables à tout moment.
- **Application multilingue** : Interface traduite en 7 langues (`Français`, `English`, `Español`, `Deutsch`, `Italiano`, `Português`, `العربية`) et prise en charge de plus de 15 langues pour la retranscription et la traduction des résumés.
- **Synchronisation multi-appareils** : Fonctionnement immédiat en local dans le navigateur avec connexion Google et synchronisation temps réel (Firebase Authentication & Firestore) pour retrouver vos notes entre téléphone et ordinateur.
- **Édition, lecture & export** : Éditez le titre ou la transcription, réécoutez l’audio enregistré et exportez vos notes en Markdown (`.md`).

## Stack technique

- **Frontend** : React, TypeScript, Tailwind CSS
- **Backend** : Node.js, Express
- **Base de données & Authentification** : Firebase Firestore & Firebase Auth
