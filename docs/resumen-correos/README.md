# Resumen diario de correos (etapa 3)

Script de Google Apps Script que vive en la cuenta de Google de la usuaria. Una vez al día lee su Gmail, busca compromisos,
plazos, pagos y pedidos con sus fechas, y le envía a ella misma un correo con:

- **Próximos días:** lo que tiene fecha en los próximos 7 días, también de correos anteriores.
- **Correos nuevos con posibles pendientes:** agrupados en Plazo, Agenda, Pago y Pedido, con la frase donde lo encontró y un
  enlace al correo.

## Qué garantiza

- **Solo lectura:** el permiso de Gmail es `gmail.readonly`, fijado en `appsscript.json`. No puede responder, borrar, mover
  ni marcar correos, aunque se quisiera.
- **Sin IA ni servicios externos:** funciona con palabras clave y fechas en español, y todo ocurre dentro de Google.
- **Solo se escribe a ella misma:** el único correo que envía es el resumen, a su propia cuenta.
- **Lo que guarda:** en la cuenta solo queda asunto, remitente, tipo y fecha de lo que tiene fecha próxima; nunca el texto.
- **Lo que deja fuera:** promociones, redes sociales, foros, compras y envíos masivos (correos con «darse de baja»).

## Instalación (unos 10 minutos, en el navegador donde ella tiene abierto su Gmail)

1. Abrir **script.google.com**. Arriba a la derecha, verificar que la cuenta sea la del Gmail de trabajo; si tiene varias
   cuentas, tocar la foto y cambiar.
2. Tocar **Nuevo proyecto** y cambiarle el nombre, arriba a la izquierda, por «Resumen de correos».
3. **Configuración del proyecto** (engranaje, a la izquierda): marcar **Mostrar el archivo de manifiesto
   "appsscript.json" en el editor**.
4. Volver al **Editor** (`< >`), abrir `appsscript.json`, borrar todo y pegar el contenido de
   https://raw.githubusercontent.com/isgrom1/FreelanceVet/main/docs/resumen-correos/appsscript.json
5. Abrir `Código.gs`, borrar todo y pegar el contenido de
   https://raw.githubusercontent.com/isgrom1/FreelanceVet/main/docs/resumen-correos/ResumenCorreos.gs
6. Guardar con Ctrl + S.
7. En la barra de arriba, elegir la función **instalar** y tocar **Ejecutar**.
   - **Revisar permisos** › elegir su cuenta.
   - Aparece «Google no ha verificado esta app». Es normal: la app es suya y la está usando ella misma. Tocar
     **Configuración avanzada** › **Ir a Resumen de correos (no seguro)** › **Permitir**.
8. En un minuto le llega a su Gmail un correo **«[Prueba] Resumen de correos…»** con los últimos 3 días.
   Desde el día siguiente llega solo cada mañana, entre las 7:00 y las 8:00.

## Ajustes

Al comienzo del script está `CONFIG`:

- `HORA_DEL_RESUMEN`: hora de llegada.
- `DIAS_PROXIMOS`: cuántos días hacia adelante se muestran.
- `EXCLUIR_REMITENTES`: remitentes que nunca deben aparecer.

Después de cambiar la hora, volver a ejecutar **instalar**.

- **Apagarlo:** ejecutar **desinstalar**.
- **Probar sin esperar al día siguiente:** ejecutar **probar**.

## Limitaciones

Busca palabras y fechas, así que se le pueden escapar pendientes escritos de forma poco habitual, o puede incluir alguno
que no lo es. El resumen lo dice y siempre enlaza al correo original. Se probó con datos simulados fuera de Google; la
primera prueba real es el paso 8.
