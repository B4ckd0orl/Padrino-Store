# Changelog — Padrino Store

Cada release de GitHub usa este archivo como cuerpo (`body`) del release.
El diálogo de actualización en la app lo parsea y muestra como lista.

**Formato:** una línea por cambio. El CI toma todo lo que hay bajo
"Próxima release" hasta "## Archivo" y lo publica como notas del release.

---

## Próxima release

- ACTUALIZACIÓN OFICIAL — PADRINO STORE
- Reparada la captura de enlaces, rota desde la v1.57: al pedirle a la consola que descargara, el fichero salía con un nombre que no era el suyo. Vuelve a funcionar.
- La tienda recupera paquetes incompletos de `/data/downloads/packages` después de un reinicio inesperado y muestra **Retomar** en Descargas y en la página del juego cuando identifica una única fuente del catálogo.
- "Actualizaciones" y "Parches" ya aparecen en la lista de fuentes de cada juego, cada uno en su apartado y debajo de los complementos. Antes no se veían en absoluto.
- "Juego + complementos" siempre pone el juego en la cola, aunque tengas marcada una actualización. Antes podía colar una actualización en su lugar y quedarte sin nada que instalar.
- El consejo "usar la alternativa mejor" ya no te lleva de un juego a su actualización: solo compara cosas del mismo tipo.
- "Empezar desde cero" ahora sí vacía la cola de verdad, y nunca se lleva por delante una descarga en pausa ni nada que ya haya bajado gigabytes.
- "Empezar desde cero" ya no se queda armado: caduca a los 3 segundos y se cancela si te vas a otra fila, para que una pulsación despistada no borre nada.
- Nuevo "Reparar la tienda" en Ajustes: borra los restos de descargas que ya no valen para nada y arregla los ficheros de estado dañados. Te dice cuánto ha limpiado y cuánto espacio ha liberado.
- Nuevo "Empezar desde cero" en Ajustes: vacía la cola y los ficheros temporales, guarda una copia antes de tocar nada y conserva tus listas y ajustes.
- Se limpian los archivos intermedios de las descargas por partes: eran la mayor pérdida de espacio de la tienda y nunca se borraban solos.
- La tienda se pone sola en orden al arrancar, sin estorbar a las primeras pantallas.
- El número de versión del aviso de actualización salía más pequeño de lo previsto; las teclas pequeñas del teclado se dibujaban un punto por debajo de su tamaño.
- 15 géneros del catálogo se mostraban sin traducir, en inglés o en japonés, en los 28 idiomas. Ya están traducidos.

## Archivo

El historial de versiones anteriores vive en las releases de GitHub
(https://github.com/B4ckd0orl/Padrino-Store/releases).
