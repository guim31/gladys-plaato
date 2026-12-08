# Plaato (Open Plaato Keg)

## Descripción general

Esta integración trae a Gladys sus básculas **Plaato Keg** y sus sensores de
fermentación **Plaato Airlock**: cerveza restante, último servicio,
temperatura del barril, fuga, burbujas por minuto y temperatura de
fermentación.

Plaato dejó de fabricar sus dispositivos de elaboración de cerveza y **cerró
su nube en noviembre de 2025**: la antigua app Plaato y sus tokens ya no
funcionan. Los dispositivos siguen funcionando con **Open Plaato Keg**, un
servidor libre que usted ejecuta en su red y que habla el protocolo de los
dispositivos. Esta integración lee ese servidor: todo se queda en su red local.

> Desarrollada sin el hardware: sus comentarios son bienvenidos. La
> integración se probó contra la API de Open Plaato Keg tal como está
> documentada y programada, no contra un barril ni un airlock reales.

## Requisitos

- Gladys 5.2.0 o posterior.
- Un servidor [Open Plaato Keg](https://github.com/DarkJaeger/open-plaato-keg)
  (se recomienda la versión 0.1.9x o posterior), accesible desde Gladys.
- Sus barriles y airlocks apuntando a ese servidor (vea más abajo).

## Instalar el servidor

1. Ejecute el servidor, por ejemplo con Docker:
   `docker run -d -p 1234:1234 -p 8085:8085 ghcr.io/darkjaeger/open-plaato-keg:latest`
   (añada un volumen para su base de datos, vea su documentación).
2. Restablezca cada barril o airlock (la llave amarilla de reset, o un imán),
   conéctese a su red Wi-Fi `PLAATO-XXXXX` y abra `http://192.168.4.1`.
3. Introduzca su red Wi-Fi (solo 2,4 GHz), un **auth token** de 32 caracteres
   (cifras y letras a-f, uno por dispositivo: se convierte en su identificador),
   la dirección del servidor como **host** y `1234` como **port**.
4. Abra la interfaz web del servidor (`http://<servidor>:8085`): el
   dispositivo aparece en menos de un minuto. Si lo desea, póngale una
   etiqueta allí.

## Configuración

En la pestaña **Configuración** de la integración:

- **Dirección del servidor**: la dirección de la interfaz web del servidor,
  p. ej. `http://192.168.1.20:8085`. Detrás de un proxy inverso con
  contraseña, use `https://usuario:contraseña@host`.
- **Intervalo de actualización**: de 30 segundos a 5 minutos (1 minuto por
  defecto).
- **Unidad de temperatura en Gladys**: Celsius o Fahrenheit; las temperaturas
  se convierten.
- **Unidad enviada por los airlocks**: el airlock no indica su unidad. Elija
  la configurada en la app Plaato antes del cierre de la nube (Celsius por
  defecto).
- **Barril casi vacío por debajo de**: el umbral de la función «Barril casi
  vacío».
- **Idioma de los nombres y mensajes**: los nombres de los nuevos
  dispositivos y la frase de la acción de escena.

Pulse luego **Probar la conexión**: se muestran la versión del servidor y
cuántos barriles y airlocks conoce. Añada los dispositivos en la pestaña
**Descubrir**.

## Dispositivos

**Plaato Keg** (un dispositivo por barril):

| Función              | Significado                                                  |
| -------------------- | ------------------------------------------------------------ |
| Cerveza restante (%) | Parte del barril que queda                                   |
| Cerveza restante     | Litros restantes                                             |
| Último servicio      | Litros del último servicio                                   |
| Temperatura          | Temperatura del barril                                       |
| Barril casi vacío    | «Bajo» cuando la cerveza restante está en el umbral o debajo |
| Fuga                 | Fuga detectada por el barril                                 |
| Cerveza              | Estilo y graduación del servidor, p. ej. «IPA · 5.25 %»      |

Gladys conoce el litro pero no el galón ni el kilogramo: los galones y las
onzas se convierten a litros. En **modo peso**, el barril pesa la cerveza y un
kilogramo se muestra como un litro (una cerveza pesa de 1,00 a 1,02 kg por
litro).

**Plaato Airlock** (un dispositivo por airlock):

| Función             | Significado                                          |
| ------------------- | ---------------------------------------------------- |
| Burbujas por minuto | Actividad de fermentación, calculada por el servidor |
| Burbujas contadas   | Burbujas contadas desde la instalación               |
| Temperatura         | Temperatura medida por el airlock                    |

Un barril que pierde la conexión con el servidor no publica nada hasta que
vuelve, para que un valor antiguo nunca parezca reciente.

## Widget

El widget **Plaato** lista los barriles y airlocks añadidos a Gladys, con el
nombre que usted les dio: la cerveza, los litros restantes y la temperatura de
cada barril, con una insignia para la parte restante (naranja en el umbral),
una fuga o un barril sin conexión; las burbujas por minuto y la temperatura de
cada airlock, con una insignia «Fermentando». La configuración del widget
permite ocultar los barriles o los airlocks.

## Disparadores de escena

- **Plaato: barril casi vacío**: una vez cuando la cerveza restante del barril
  baja al umbral elegido (5 a 30 %); se rearma cuando el barril se rellena 10
  puntos por encima. Variables: el porcentaje y los litros restantes, la
  cerveza.
- **Plaato: fermentación terminada**: el airlock burbujeó al doble del umbral
  elegido o más (1 a 10 burbujas por minuto) y luego se quedó por debajo dos
  horas. Una vez por fermentación. Variables: las burbujas por minuto, la
  temperatura.

## Acción de escena

**Plaato: leer un barril** lee un barril (30 segundos como máximo) y pasa sus
cifras a los siguientes pasos: el porcentaje y los litros restantes, el último
servicio, la temperatura, la cerveza y una frase lista como «Quedan 3,8 L de
IPA (12 %).» en el idioma de la configuración. Falla cuando el barril está sin
conexión o el servidor no responde.

## Ejemplos de escenas

- Cuando **Plaato: barril casi vacío** al 10 %, envíese un mensaje: «¡Hora de
  elaborar!».
- Cuando **Plaato: fermentación terminada**, envíe un mensaje para enfriar y
  embotellar.
- Cada viernes a las 18 h, **Plaato: leer un barril** y luego envíe la frase
  de resumen.

## Solución de problemas

- **«El servidor Open Plaato Keg no responde»**: compruebe la dirección y el
  puerto (8085 por defecto, la interfaz web, no 1234) y que el servidor esté en
  marcha. Gladys y el servidor deben estar en la misma red, o el puerto
  accesible.
- **«Esta dirección no es un servidor Open Plaato Keg»**: la dirección
  responde, pero no con la API del servidor (otra aplicación, una página de
  inicio de sesión).
- **Falta un dispositivo**: primero debe aparecer en la interfaz web del
  servidor. Pulse luego **Escanear** en la pestaña Descubrir.
- **Sin valores**: un dispositivo publica sus valores una vez añadido en
  Gladys. Para más detalles, configure `LOG_LEVEL=debug` y lea los registros
  de la integración.

## Límites

- La densidad y la graduación estimadas del airlock venían de la nube Plaato:
  el dispositivo no las mide y desaparecieron con la nube.
- La integración solo lee: no tara, no calibra ni cambia las unidades de un
  barril (use la interfaz web del servidor).
- Con las versiones de Open Plaato Keg sin lista de barriles conectados, un
  barril sin conexión sigue mostrando sus últimos valores.
- El servidor no indica cuándo un airlock deja de enviar: sus últimos valores
  siguen mostrándose, y una fermentación que termina durante un reinicio de la
  integración no dispara nada.
- Sin relación con Plaato ni con el proyecto Open Plaato Keg.
