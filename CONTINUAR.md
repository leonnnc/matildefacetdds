# Continuar el trabajo — matildefacetdds.com

## Estado actual

El sitio público está implementado como HTML, CSS y JavaScript sin frameworks, con modo demostración cuando Firebase no está configurado.

### Cambios completados en la última sesión

- Añadidos metadatos Open Graph y Twitter con imágenes absolutas en:
  - `index.html`
  - `contact.html`
  - `appointment.html`
- Ocultada la sección de reseñas hasta contar con testimonios reales verificados.
- Eliminado del menú principal el enlace a reseñas mientras la sección permanezca desactivada.
- Corregidos los botones «Get directions» para que apunten a Google Maps.
- Mejorado el renderizado de los datos de contacto en `assets/js/site.js`.
- Verificada la sintaxis JavaScript con `node --check`.
- Verificado el formato del diff con `git diff --check`.
- **Doble agendamiento corregido**: cada fecha+hora es un único documento de `availability`, de
  modo que Firestore rechaza el segundo intento sobre el mismo horario. La lista se actualiza en
  vivo, el panel libera el horario al cancelar y avisa de horarios duplicados.
  → **Requiere volver a publicar `firestore.rules`** (ver README, sección 4.5).

## Archivos principales

- `index.html` — página de inicio.
- `appointment.html` — solicitud de cita en cuatro pasos.
- `contact.html` — contacto y solicitud de historial dental.
- `admin.html` — panel de administración.
- `assets/js/content.js` — contenido inicial bilingüe EN/ES.
- `assets/js/site.js` — renderizado, idioma, tema y contenido.
- `assets/js/forms.js` — formularios públicos.
- `assets/js/admin.js` — panel de administración.
- `assets/js/fb.js` — conexión opcional con Firebase.
- `firestore.rules` y `storage.rules` — reglas de seguridad.

## Próximo trabajo recomendado

1. Abrir el sitio en local y revisar visualmente escritorio y móvil.
2. Comprobar que el selector EN/ES cambia también el contenido de los formularios.
3. Sustituir las imágenes de referencia por fotografías reales del consultorio y la doctora.
4. Añadir reseñas reales desde el panel y volver a activar `testimonials.enabled`.
5. Configurar las claves reales de Firebase en `assets/js/firebase-config.js`.
6. Probar el envío de citas, mensajes y solicitudes de historial con Firebase conectado.
7. Revisar las reglas de Firestore y Storage antes de publicar.
8. Añadir una política de privacidad y consentimiento específico para datos de salud/HIPAA, revisados por asesoría legal.
9. Publicar el sitio en el hosting elegido y validar el dominio canónico.
10. Ejecutar una revisión final de enlaces, accesibilidad, SEO y formularios en producción.

## Cómo probar localmente

Desde la carpeta del proyecto:

```bash
python -m http.server 8080
```

Después abrir:

- Sitio: `http://localhost:8080`
- Panel: `http://localhost:8080/admin.html`

## Notas importantes

- No publicar testimonios ficticios ni las imágenes de referencia como si fueran reales.
- El modo demostración permite navegar y editar localmente, pero no guarda datos en una base remota.
- Las claves web de Firebase no sustituyen las reglas de seguridad.
- Los datos de pacientes deben permanecer protegidos y no deben probarse con información clínica real en modo demo.
