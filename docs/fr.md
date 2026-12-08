# Plaato (Open Plaato Keg)

## Présentation

Cette intégration amène dans Gladys vos balances **Plaato Keg** et vos
capteurs de fermentation **Plaato Airlock** : bière restante, dernier service,
température du fût, fuite, bulles par minute et température de fermentation.

Plaato a arrêté ses appareils de brassage et **fermé son cloud en novembre
2025** : l'ancienne appli Plaato et ses jetons ne fonctionnent plus. Les
appareils continuent de marcher avec **Open Plaato Keg**, un serveur libre que
vous faites tourner sur votre réseau et qui parle le protocole des appareils.
Cette intégration lit ce serveur : tout reste sur votre réseau local.

> Développée sans le matériel : vos retours sont les bienvenus. L'intégration
> a été testée contre l'API d'Open Plaato Keg telle que documentée et codée,
> pas contre un vrai fût ni un vrai barboteur.

## Prérequis

- Gladys 5.2.0 ou plus récent.
- Un serveur [Open Plaato Keg](https://github.com/DarkJaeger/open-plaato-keg)
  (version 0.1.9x ou plus récente conseillée), joignable depuis Gladys.
- Vos fûts et barboteurs dirigés vers ce serveur (voir ci-dessous).

## Installer le serveur

1. Lancez le serveur, par exemple avec Docker :
   `docker run -d -p 1234:1234 -p 8085:8085 ghcr.io/darkjaeger/open-plaato-keg:latest`
   (ajoutez un volume pour sa base, voir sa documentation).
2. Réinitialisez chaque fût ou barboteur (la clé jaune de reset, ou un
   aimant), connectez-vous à son réseau Wi-Fi `PLAATO-XXXXX` et ouvrez
   `http://192.168.4.1`.
3. Saisissez votre réseau Wi-Fi (2,4 GHz seulement), un **auth token** de 32
   caractères (chiffres et lettres a-f, un par appareil : il devient son
   identifiant), l'adresse du serveur comme **host** et `1234` comme **port**.
4. Ouvrez l'interface web du serveur (`http://<serveur>:8085`) : l'appareil
   apparaît en moins d'une minute. Donnez-lui un libellé si vous le souhaitez.

## Configuration

Dans l'onglet **Configuration** de l'intégration :

- **Adresse du serveur** : l'adresse de l'interface web du serveur, par
  exemple `http://192.168.1.20:8085`. Derrière un proxy inverse avec mot de
  passe, utilisez `https://utilisateur:motdepasse@hote`.
- **Intervalle de rafraîchissement** : de 30 secondes à 5 minutes (1 minute
  par défaut).
- **Unité de température dans Gladys** : Celsius ou Fahrenheit ; les
  températures sont converties.
- **Unité envoyée par les barboteurs** : le barboteur n'indique pas son unité.
  Choisissez celle réglée dans l'appli Plaato avant la fermeture du cloud
  (Celsius par défaut).
- **Fût presque vide en dessous de** : le seuil de la fonctionnalité « Fût
  presque vide ».
- **Langue des noms et des messages** : les noms des nouveaux appareils et la
  phrase de l'action de scène.

Appuyez ensuite sur **Tester la connexion** : la version du serveur et le
nombre de fûts et de barboteurs s'affichent. Ajoutez les appareils dans
l'onglet **Découverte**.

## Appareils

**Plaato Keg** (un appareil par fût) :

| Fonctionnalité     | Signification                                                  |
| ------------------ | -------------------------------------------------------------- |
| Bière restante (%) | Part du fût qui reste                                          |
| Bière restante     | Litres restants                                                |
| Dernier service    | Litres du dernier service                                      |
| Température        | Température du fût                                             |
| Fût presque vide   | « Bas » quand la bière restante est au seuil ou en dessous     |
| Fuite              | Fuite détectée par le fût                                      |
| Bière              | Style et degré réglés sur le serveur, par ex. « IPA · 5.25 % » |

Gladys connaît le litre mais ni le gallon ni le kilogramme : gallons et onces
sont convertis en litres. En **mode poids**, le fût pèse la bière et un
kilogramme est affiché comme un litre (une bière pèse de 1,00 à 1,02 kg par
litre).

**Plaato Airlock** (un appareil par barboteur) :

| Fonctionnalité    | Signification                                     |
| ----------------- | ------------------------------------------------- |
| Bulles par minute | Activité de fermentation, calculée par le serveur |
| Bulles comptées   | Bulles comptées depuis l'installation             |
| Température       | Température mesurée par le barboteur              |

Un fût qui perd sa connexion au serveur ne publie plus rien jusqu'à son
retour, pour qu'une ancienne valeur ne paraisse jamais récente.

## Widget

Le widget **Plaato** liste les fûts et barboteurs ajoutés à Gladys, avec le
nom que vous leur avez donné : la bière, les litres restants et la température
de chaque fût, avec un badge pour la part restante (orange au seuil), une fuite
ou un fût hors ligne ; les bulles par minute et la température de chaque
barboteur, avec un badge « Fermente ». Les réglages du widget permettent de
masquer les fûts ou les barboteurs.

## Déclencheurs de scène

- **Plaato : fût presque vide** : une fois quand la bière restante du fût
  descend au seuil choisi (5 à 30 %) ; réarmé quand le fût est rempli 10 points
  au-dessus. Variables : le pourcentage et les litres restants, la bière.
- **Plaato : fermentation terminée** : le barboteur a bullé au double du seuil
  choisi ou plus (1 à 10 bulles par minute), puis est resté en dessous pendant
  deux heures. Une fois par fermentation. Variables : les bulles par minute,
  la température.

## Action de scène

**Plaato : lire un fût** lit un fût (30 secondes au plus) et passe ses
chiffres à la suite de la scène : le pourcentage et les litres restants, le
dernier service, la température, la bière, et une phrase toute prête comme
« Il reste 3,8 L d’IPA (12 %). » dans la langue de la configuration. Elle
échoue quand le fût est hors ligne ou que le serveur ne répond pas.

## Exemples de scènes

- Quand **Plaato : fût presque vide** à 10 %, envoyez-vous un message :
  « C'est l'heure de brasser ! ».
- Quand **Plaato : fermentation terminée**, envoyez un message pour passer au
  froid et embouteiller.
- Chaque vendredi à 18 h, **Plaato : lire un fût**, puis envoyez la phrase de
  résumé.

## Dépannage

- **« Le serveur Open Plaato Keg ne répond pas »** : vérifiez l'adresse et le
  port (8085 par défaut, l'interface web, pas 1234) et que le serveur tourne.
  Gladys et le serveur doivent être sur le même réseau, ou le port joignable.
- **« Cette adresse n'est pas un serveur Open Plaato Keg »** : l'adresse
  répond, mais pas avec l'API du serveur (autre application, page de
  connexion).
- **Un appareil manque** : il doit d'abord apparaître dans l'interface web du
  serveur. Appuyez ensuite sur **Scanner** dans l'onglet Découverte.
- **Aucune valeur** : un appareil publie ses valeurs une fois ajouté dans
  Gladys. Pour plus de détails, réglez `LOG_LEVEL=debug` et lisez les logs de
  l'intégration.

## Limites

- La densité et le degré d'alcool estimés du barboteur venaient du cloud
  Plaato : l'appareil ne les mesure pas, ils ont disparu avec le cloud.
- L'intégration ne fait que lire : elle ne tare pas, n'étalonne pas et ne
  change pas les unités d'un fût (utilisez l'interface web du serveur).
- Avec les versions d'Open Plaato Keg sans liste des fûts connectés, un fût
  hors ligne continue d'afficher ses dernières valeurs.
- Le serveur n'indique pas quand un barboteur cesse d'envoyer : ses dernières
  valeurs restent affichées, et une fermentation qui se termine pendant un
  redémarrage de l'intégration ne déclenche rien.
- Sans lien avec Plaato ni avec le projet Open Plaato Keg.
