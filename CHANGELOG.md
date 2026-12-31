# Changelog — Padrino Store

Cada release de GitHub usa este archivo como cuerpo (`body`) del release.
El diálogo de actualización en la app lo parsea y muestra como lista.

**Formato:** una línea por cambio. El CI toma todo lo que hay bajo
"Próxima release" hasta "## Archivo" y lo publica como notas del release.

---

## Próxima release

- ACTUALIZACIÓN OFICIAL — PADRINO STORE
- 13 juegos nuevos en el catálogo, con su carátula y sus descargas.
- Más de 3.000 enlaces de respaldo nuevos en los juegos que ya había.
- El orden en que se ofrecen las fuentes de un juego sigue ahora cuáles respondieron en la revisión reciente.
- Casi 2.000 enlaces que su host ya no conserva quedan marcados como no disponibles, para que se elija otra fuente.
- La descarga desde los hosts gratuitos sigue ahora la cuenta atrás que indica el propio host y comprueba el enlace antes de usarlo.
- La ficha de un juego avisa si su descarga ya trae todos sus DLC incluidos.
- Si la carátula remota no llega, se usa la copia que ya trae la app (193 juegos la tienen).
- Si un enlace muere durante la descarga, la cola pasa sola al mismo archivo en otro host.
- Si el archivo de un enlace pegado no pesa lo que la descarga espera, se avisa antes de bajarlo.
- En Homebrew, el filtro «Ports» reúne los juegos que se llevaron a la consola.
- En Archivos ya se puede ver en cuadrícula, además de en lista.
- Moverse por los filtros es más rápido con los botones de hombro.
- Nuevo diseño en toda la app: barra superior con búsqueda, red e idioma, fondo con rejilla y resplandor verde, y el verde de la marca en lugar del ámbar.
- Las capturas de pantalla muestran su error en vez de quedarse mudas.
- «Reparar la tienda» ya no se detiene si un archivo no se puede borrar, y el número que enseña es el que limpió de verdad.
- Se retiró la fila «Control desde el móvil» de Ajustes.
- Los datos guardados se protegen de listas corruptas (tope de 1.000 entradas).
- Las listas y galerías abren más rápido: carátulas precargadas y menos descargas al abrir fotos.
- La biblioteca termina ya con el nombre de Padrino Store en los 28 idiomas.
- Al abrir una ficha desde Archivos, Comprimir o Ajustes, el botón de volver ya no sale con texto sin traducir.
- La pantalla de bienvenida usa ahora los mismos colores que el resto de la app.
- Abrir la ficha de un juego ya descargado ya no reproduce el aviso ni el sonido de «descarga completa».
- Volver atrás tras entrar a un juego desde el aviso de descarga ya no pierde el foco de la lista.
- El contador de fotos y el margen del visor se colocan bien también en los idiomas de derecha a izquierda.
- La ventana de consejos de descarga ya no busca un botón cuando no hay consejos que mostrar.
- Al elegir «Otra fuente» desde Opciones, el foco vuelve al botón que abrió esa lista.
- Las tarjetas de fuente, el panel de detalle y la barra superior usan ya los bordes y fondos compartidos de la app.
- Si el conjunto de archivos de un juego está dañado, sus fuentes ya aparecen listadas en el selector en vez de dejarlo vacío.
- El aviso de ShadowMount ya no aparece al abrir una ficha que todavía no tiene ninguna descarga empezada.
- El botón de volver ya no nombra la biblioteca cuando regresa a una ficha que ya no está en el catálogo.
- Volver atrás ya no puede pisar otro cambio que ocurra en el mismo momento.
- La fila de géneros ya no pinta una franja blanca sobre sus tarjetas en el borde derecho.
- Si un proveedor responde «servidor ocupado» (429), la descarga espera el tiempo que él mismo pide y reintenta sola; si sigue negándose, falla para que elijas otra fuente.
- Los textos secundarios de toda la app se aclararon para que se lean mejor sobre el fondo oscuro.

## Archivo

El historial de versiones anteriores vive en las releases de GitHub
(https://github.com/B4ckd0orl/Padrino-Store/releases).

La release v1.85 llegó a publicarse y se retiró después: hoy no queda tag
ni release con ese número (por eso el salto de v1.84 a v1.86).
