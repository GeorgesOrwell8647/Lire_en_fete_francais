# 📚 Reviz — ton copilote de révisions

Web-app qui répond au cahier des charges « S'organiser » : aider collégiens, lycéens et étudiants à
planifier leurs révisions intelligemment, sans surcharge ni procrastination.

## Lancer le site

Aucune installation : ouvrir `index.html` dans un navigateur (mobile, PC, Mac),
ou servir le dossier :

```bash
cd reviz-app
python3 -m http.server 8080
# puis http://localhost:8080
```

## Couverture des attentes du document

| Attente | Implémentation |
|---|---|
| Regard d'ensemble, devoirs qui se mélangent | Tableau de bord + charge de travail sur 7 jours + planning par date |
| Motiver les élèves qui procrastinent (scroll, jeux) | Profil « procrastinateur » : sessions courtes, encouragements fréquents, mode focus |
| Réviser la veille → stress | Rappels étalés automatiquement (répétition espacée), cadre rassurant, profil « veille » |
| Réviser efficacement (méthodes scientifiques) | Répétition espacée + rappel actif, flashcards, quiz/QCM |
| Saisir un cours (+ pièce jointe) avec restrictions | Formulaire cours : matière, difficulté, temps/jour, date de contrôle, fichier, notes |
| Rappels + notifications + encouragements | Planning automatique, Notification API, toasts, messages motivants |
| Série type Duolingo | Streak quotidien, record, célébrations |
| Freemium + pubs discrètes | Une pub/jour à l'ouverture, déblocage par pub, abonnement Premium (démo) |
| Chat IA relié aux cours | Tuteur IA (démo, Premium / pub) qui s'appuie sur les notes du cours |
| Quiz, QCM, flashcards → Anki (CSV) | Création manuelle + génération depuis les notes, export CSV compatible Anki |
| Interfaces selon profils | 4 profils : procrastinateur, veille, organisé, optimiseur (thème + ton + durées) |
| Parrainage, streaks communs | Code de parrainage, groupes avec série partagée |
| Liens vers cours YouTube etc. | Section « cours vidéo recommandés » (emplacements affiliés) |
| Pomodoro, timers, blocage apps, musique libre | Pomodoro + chronomètre de session, sons générés (pluie, vagues, lo-fi), conseil anti-distraction |
| Mobile, PC, Mac | Web-app responsive, installable (écran d'accueil), fonctionne partout |

## Limites de cette première version (v1 web)

- Les notifications fonctionnent quand le site est ouvert dans un onglet (une version installée /
  mobile native permettrait des push même fermé).
- Le « chat IA » et la génération de quiz/cartes sont des démonstrations locales (aucun serveur) ;
  brancher une API (ex. Mistral) pour un vrai tuteur.
- Le blocage d'applications et les données synchronisées entre appareils nécessitent une app installée
  + un backend (prochaine étape).
- Les données sont stockées localement (localStorage), sans compte.
