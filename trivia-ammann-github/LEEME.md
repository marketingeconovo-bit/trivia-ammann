# TRIVIA TÉCNICA AMMANN — Guía rápida

Trivia en vivo estilo Kahoot para la capacitación técnica AMMANN.
El presentador proyecta la pantalla principal y cada participante juega desde su celular escaneando el QR. No hace falta registrarse ni descargar nada.

---

## ¿Cómo funciona por dentro?

| Pieza | Qué hace |
|---|---|
| **Servidor** (`server.js`, Node.js) | Crea las partidas, maneja el temporizador, recibe las respuestas, calcula los puntajes y arma el ranking. |
| **Tiempo real** (Socket.IO / WebSockets) | Sincroniza al instante la pantalla principal y todos los celulares. |
| **Pantalla del presentador** (`/`) | Crear partida, QR, sala de espera, preguntas, resultados, ranking y podio. |
| **Pantalla del participante** (`/jugar`) | Ingreso con nombre y apellido, botones de respuesta, resultado de cada pregunta y puesto final. |
| **Preguntas** (`questions.js`) | Las 10 preguntas. Este archivo **sólo** está en el servidor. |

**Seguridad del juego**
- Las respuestas correctas nunca viajan a los celulares (ni a la pantalla principal) mientras la pregunta está abierta. Se envían recién cuando termina el tiempo.
- El tiempo de respuesta se mide en el servidor, no en el celular: no se puede trucar.
- Cada participante puede responder **una sola vez** por pregunta; no puede cambiar la respuesta.
- Pasado el tiempo, el servidor rechaza cualquier respuesta.
- Si un celular se recarga o pierde la señal, vuelve a entrar automáticamente con su mismo puntaje (no se duplica).
- No se permiten dos participantes con el mismo nombre en la misma partida.

**Puntaje**

```
Respuesta correcta:   puntos = 1000 × (segundos restantes ÷ 20)
Respuesta incorrecta: 0 puntos
Sin responder:        0 puntos
```

Ejemplos: correcta al segundo 1 → 950 pts · al segundo 5 → 750 pts · al segundo 15 → 250 pts.
Si dos participantes empatan en puntos, queda arriba el que respondió más rápido en total.
(Para cambiar las reglas: función `calcPoints` en `server.js`.)

---

## Opción A — Publicarla en internet (recomendada)

Así la app queda con un link fijo (ej. `https://trivia-ammann.onrender.com`) y los participantes pueden entrar con datos móviles o cualquier Wi-Fi. Gratis.

### 1. Subir el proyecto a GitHub
1. Creá una cuenta en https://github.com (si no tenés).
2. Arriba a la derecha: **+ → New repository** → nombre `trivia-ammann` → **Create repository**.
3. En la página del repositorio nuevo, hacé clic en **uploading an existing file**.
4. Arrastrá **todo el contenido** de la carpeta `trivia-ammann` **excepto** la carpeta `node_modules` (pesa mucho y no hace falta).
5. **Commit changes**.

### 2. Crear el servicio en Render
1. Entrá a https://render.com y registrate con tu cuenta de GitHub.
2. **New + → Blueprint** → elegí el repositorio `trivia-ammann` → **Apply**.
   (Render lee el archivo `render.yaml` y configura todo solo.)
   - Si te pide `HOST_PIN`, podés poner un número (ej. `2026`) para que sólo vos puedas crear partidas, o dejarlo vacío.
3. Esperá 2–3 minutos a que diga **Live**. Arriba vas a ver tu link público, por ejemplo `https://trivia-ammann.onrender.com`.

Alternativa sin Blueprint: **New + → Web Service** → repositorio → *Build command* `npm install` → *Start command* `node server.js` → plan **Free**.

### 3. El día de la capacitación
1. **Abrí el link unos minutos antes.** En el plan gratis, si nadie lo usó en los últimos 15 minutos, la primera carga tarda ~1 minuto en "despertar". Después anda normal.
2. En la computadora conectada al proyector, abrí tu link → **CREAR PARTIDA**.
3. El QR y el link que aparecen ya apuntan a tu dirección pública: los participantes escanean y entran.

> En Render, el QR se genera automáticamente con la dirección pública (variable `RENDER_EXTERNAL_URL`). En otro hosting, configurá la variable de entorno `PUBLIC_URL` con tu dirección (ej. `https://mi-trivia.com`).

---

## Opción B — Usarla desde tu computadora, en la red Wi-Fi del lugar

Sin internet externo, sin cuentas. Todos (la compu y los celulares) tienen que estar **en la misma red Wi-Fi**.

1. Instalá **Node.js LTS** desde https://nodejs.org (una sola vez).
2. Abrí la carpeta `trivia-ammann` y hacé doble clic en **`INICIAR-TRIVIA.bat`**.
   - La primera vez instala los componentes (necesita internet ese momento).
   - Se abre el navegador en `http://localhost:3000`.
   - **No cierres la ventana negra** mientras dure la trivia.
3. **CREAR PARTIDA** → el QR apunta automáticamente a la IP de tu compu en la red (ej. `http://192.168.0.15:3000/jugar?code=...`).

Si los celulares no pueden entrar:
- Windows puede preguntar si permitís el acceso a la red a "Node.js": elegí **Permitir** (redes privadas).
- Algunas redes de invitados o de hoteles aíslan los dispositivos entre sí; en ese caso usá la Opción A o compartí internet desde un celular.

### Variante: link público desde tu compu (sin Render)
Con [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/) podés exponer tu compu a internet por un rato:
```
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:3000
```
Te da un link `https://xxxx.trycloudflare.com`. **Abrí la pantalla del presentador desde ese link** (no desde localhost) y el QR va a usar esa dirección.

---

## Cómo se juega (presentador)

1. **CREAR PARTIDA** → aparece el código de 6 dígitos, el QR y el link.
2. Los participantes se suman y aparecen en la lista en tiempo real. (Si alguien entra con un nombre incorrecto, hacé clic en su nombre para quitarlo.)
3. **INICIAR TRIVIA** → cada pregunta muestra primero el número (4 s) y después las 4 opciones con 20 segundos.
4. La pregunta se cierra sola al terminar el tiempo o cuando respondieron todos. También podés cerrarla con **Cerrar pregunta ahora**.
5. **VER RANKING** → **SIGUIENTE PREGUNTA** → … → **VER PODIO FINAL**.
6. Al final: **JUGAR DE NUEVO** (mismo código, mismos participantes, puntajes en cero), **Descargar resultados (CSV)** para Excel, o **Nueva partida**.

Atajos: la barra espaciadora, Enter, → o el botón "siguiente" de un control de presentaciones avanzan al paso siguiente. 🔊 activa/desactiva el sonido, ⛶ pone pantalla completa.
Si se recarga la pantalla del presentador, la partida se recupera sola.

---

## Cambiar las preguntas

Editá `questions.js`. Cada pregunta tiene:
```js
{
  text: 'Texto de la pregunta',
  options: ['Opción A', 'Opción B', 'Opción C', 'Opción D'],
  correct: 2, // 0 = A, 1 = B, 2 = C, 3 = D
},
```
Si está publicada en Render, subí el archivo modificado a GitHub y Render se actualiza solo.

## Verificación automática

`npm test` levanta el servidor, conecta un presentador y 3 celulares de prueba y comprueba: que la correcta no se filtre, el bloqueo de respuestas dobles y fuera de tiempo, el cálculo de puntajes, el cierre automático y el ranking final. (Sólo para control; la app real no usa participantes ficticios.)

## Estructura

```
trivia-ammann/
├── server.js            servidor + lógica del juego
├── questions.js         las 10 preguntas
├── package.json
├── render.yaml          configuración para Render
├── INICIAR-TRIVIA.bat   arranque con doble clic (Windows)
├── public/
│   ├── host.html        pantalla del presentador
│   ├── play.html        pantalla del celular
│   ├── css/style.css
│   ├── js/host.js, play.js, sound.js, fx.js
│   └── img/ammann-logo.svg, favicon.svg
└── test/simulacion.js   prueba automática
```
