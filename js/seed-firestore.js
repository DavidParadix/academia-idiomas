import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const rawCreds = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (!rawCreds) {
  console.error("Falta el secret FIREBASE_SERVICE_ACCOUNT_JSON en GitHub.");
  process.exit(1);
}

const serviceAccount = JSON.parse(rawCreds);
initializeApp({
  credential: cert(serviceAccount)
});

const db = getFirestore();

async function run() {
  const ahora = Timestamp.now();
  const adminUid = process.env.ADMIN_UID?.trim() || "admin_demo";

  console.log("Creando estructura inicial en Firestore...");

  // 1. Perfil admin (si pasas tu UID real al ejecutar el workflow, crea/actualiza ese documento)
  await db.collection("usuarios").doc(adminUid).set(
    {
      uid: adminUid,
      nombre: "Administrador YANA",
      email: "admin@academia.com",
      rol: "admin",
      idioma: "Inglés",
      nivel: "B1",
      estadoPago: "activo",
      activo: true,
      creadoEn: ahora,
      actualizadoEn: ahora
    },
    { merge: true }
  );

  // 2. Clase demo
  await db.collection("clases").doc("clase_demo").set(
    {
      titulo: "Clase Demo - Train Your Ear & Accent",
      idioma: "Inglés",
      nivel: "B1",
      profesorId: adminUid,
      fechaHora: ahora,
      zoomUrl: "https://zoom.us/j/0000000000",
      toleranciaMinutos: 5,
      estado: "programada",
      creadoEn: ahora
    },
    { merge: true }
  );

  // 3. Asistencia demo
  await db.collection("asistencias").doc(`clase_demo_${adminUid}`).set(
    {
      claseId: "clase_demo",
      tituloClase: "Clase Demo - Train Your Ear & Accent",
      usuarioId: adminUid,
      nombreUsuario: "Administrador YANA",
      emailUsuario: "admin@academia.com",
      rol: "profesor",
      estado: "a_tiempo",
      horaIngreso: ahora,
      ultimoClicEn: ahora,
      origen: "manual"
    },
    { merge: true }
  );

  // 4. Material demo
  await db.collection("materiales").doc("material_demo").set(
    {
      titulo: "Guía de Vocabulario y Acento B1",
      idioma: "Inglés",
      nivel: "B1",
      tipo: "ia_vocabulario",
      contenido: "Pronunciación guiada, expresiones clave y práctica en voz alta.",
      archivoUrl: null,
      claseId: "clase_demo",
      creadoPor: adminUid,
      creadoEn: ahora
    },
    { merge: true }
  );

  // 5. Pago demo
  await db.collection("pagos").doc("pago_demo").set(
    {
      estudianteId: "estudiante_demo",
      estudianteEmail: "estudiante.demo@correo.com",
      monto: 35,
      concepto: "Inglés Intermedio (B1)",
      metodo: "tarjeta",
      banco: null,
      referencia: null,
      comprobanteUrl: null,
      clientTxId: "tx_demo_001",
      payphoneId: null,
      autorizacion: null,
      estado: "pendiente",
      creadoEn: ahora,
      revisadoEn: null,
      confirmadoEn: null
    },
    { merge: true }
  );

  // 6. Contacto demo
  await db.collection("contactos").doc("contacto_demo").set(
    {
      nombre: "Usuario Interesado",
      telefono: "+593999999999",
      email: "interesado@mail.com",
      interes: "Cursos de Inglés A1-B2",
      mensaje: "Me interesa información sobre el curso B1 y YANA CARE.",
      creadoEn: ahora
    },
    { merge: true }
  );

  console.log("Estructura inicial creada correctamente.");
}

run().catch((err) => {
  console.error("Error ejecutando seed:", err);
  process.exit(1);
});
