# Changelog — Padrino Store

Cada release de GitHub usa este archivo como cuerpo (`body`) del release.
El diálogo de actualización en la app lo parsea y muestra como lista.

**Formato:** una línea por cambio. El CI toma todo lo que hay bajo
"Próxima release" hasta "## Archivo" y lo publica como notas del release.

---

## Próxima release

- Los juegos sin ninguna fuente viva recuperan enlaces: 225 toman fuentes nuevas (los enlaces directos se comprueban uno a uno antes de guardarlos) y 27 enlaces caídos se reparan desde archive.org; quedan 8 juegos sin nada (antes 223) y solo 1 sin ninguna fuente (antes 9).
- La tienda deja de cargar ficheros de juegos que ya no existen: desaparecen 588 ficheros de descarga que ningún juego del catálogo ni de sus ediciones gemelas servía.
- NUEVA FICHA: Phantom Blade Zero, en "próximamente": datos, capturas y carátula, todavía sin enlace de descarga.
- Un enlace que abre una página en vez del archivo se rechaza con el motivo a la vista, sin dejar la tienda esperando; el espacio del disco interno se comprueba antes de descargar, el doble espacio al instalar se avisa antes de empezar y el diálogo de captura nombra el host a resolver.
- Abrir la ficha de un juego que la consola ya instaló cerraba la tienda: el botón de descarga no tenía texto para ese estado; ahora se pinta y ningún estado desconocido rompe la ficha.
- La captura vuelve a aceptar el enlace de FileKeeper y Datanodes: su página y su archivo compartían la misma ruta, y la espera se acababa sin enlace.
- Call of Duty: Modern Warfare (2019) en archive.org responde 401, el archivo está restringido: la fuente queda marcada como no disponible con el motivo a la vista, en vez de fallar a mitad de descarga.
- Limpieza interna: desaparecen del código, los comentarios y los documentos las referencias a otras tiendas; la app se comporta igual que antes.
- El diálogo de compresión, los datos de la ficha del juego, los ajustes y los atajos ya están en español: 89 textos que se veían en inglés.
- La interfaz vuelve a la paleta dorada original: fondo cálido, superficies, acentos, tinta sobre el acento y la rampa de la barra de almacenamiento, como antes del cambio de tema.

## Archivo

El historial de versiones anteriores vive en las releases de GitHub
(https://github.com/B4ckd0orl/Padrino-Store/releases).
