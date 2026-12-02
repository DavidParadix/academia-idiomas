// js/seed-firestore.js
import { db } from "./firebase-config.js";
import {
  doc,
  setDoc,
  Timestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export async function crearEstructuraInicial() {
  try {
    console.log("Creando colecciones...");

    // 1. Crear colección 'usuarios' con un admin de prueba
    await setDoc(doc(db, "usuarios", "admin_demo"), {
      uid: "admin_demo",
      nombre: "Administrador Academia",
      email: "admin@academia.com",
      rol: "admin",
      activo: true,
      creadoEn: Timestamp.now()
    });

    // 2. Crear 'clases'
    await setDoc(doc(db, "clases", "clase_demo"), {
      titulo: "Clase Demo de Inglés",
      idioma: "Inglés",
      nivel: "B1",
      estado: "programada",
      creadoEn: Timestamp.now()
    });

    // 3. Crear 'asistencias'
    await setDoc(doc(db, "asistencias", "clase_demo_admin_demo"), {
      claseId: "clase_demo",
      usuarioId: "admin_demo",
      estado: "a_tiempo",
      origen: "manual",
      horaIngreso: Timestamp.now()
    });

    // 4. Crear 'materiales'
    await setDoc(doc(db, "materiales", "material_demo"), {
      titulo: "Guía de Vocabulario B1",
      idioma: "Inglés",
      nivel: "B1",
      tipo: "ia_vocabulario",
      creadoEn: Timestamp.now()
    });

    // 5. Crear 'pagos'
    await setDoc(doc(db, "pagos", "pago_demo"), {
      estudianteId: "estudiante_demo",
      monto: 50,
      metodo: "tarjeta",
      estado: "pendiente",
      creadoEn: Timestamp.now()
    });

    // 6. Crear 'contactos'
    await setDoc(doc(db, "contactos", "contacto_demo"), {
      nombre: "Usuario Interesado",
      email: "interesado@mail.com",
      mensaje: "Me interesa el curso de nivel B2",
      creadoEn: Timestamp.now()
    });

    console.log("¡Todas las colecciones han sido creadas con éxito!");
  } catch (error) {
    console.error("Error al crear las colecciones:", error);
  }
}
