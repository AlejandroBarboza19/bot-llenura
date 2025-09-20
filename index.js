require('dotenv').config();
const { Client } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const negocio = require('./negocio.json');
const schedule = require('node-schedule');
const axios = require('axios');

const client = new Client();

// Configuración
const ADMIN_ID = "573025630660@c.us"; // tu número personal
let clientesConPromo = new Set();
let clientesRespondidos = new Set();

// Reset diario
schedule.scheduleJob('0 0 * * *', () => {
  clientesConPromo.clear();
  clientesRespondidos.clear();
  console.log("🧹 Reset diario de clientes atendidos");
});

client.on('qr', qr => {
  console.log("📲 Escanea este QR con tu WhatsApp Business:");
  qrcode.generate(qr, { small: true });
});

client.on('ready', async () => {
  console.log("✅ Bot conectado a WhatsApp Web!");
  await new Promise(r => setTimeout(r, 2000));
  await enviarPromos3Clientes();
});

client.initialize();


// -------- FUNCIONES --------

// Escoge promoción aleatoria del JSON
function getPromoAleatoria() {
  const promos = negocio.promociones;
  const randomIndex = Math.floor(Math.random() * promos.length);
  return promos[randomIndex];
}

// Enviar promo a los 3 primeros clientes
async function enviarPromos3Clientes() {
  const chats = await client.getChats();

  const clientes = chats.filter(c =>
    !c.isGroup &&
    c.id._serialized.endsWith('@c.us') &&
    c.name !== undefined
  ).slice(0, 3);

  if (clientes.length === 0) {
    console.log("⚠️ No se encontraron clientes válidos");
    return;
  }

  for (let chat of clientes) {
    const promo = getPromoAleatoria();

    const mensaje = `💘 *Mes del Amor y la Amistad en ${negocio.nombre_restaurante}* 💘\n\n` +
      `😍 Promo especial: *${promo.nombre}* 😍\n${promo.descripcion}\n💰 Precio: $${promo.precio}\n\n` +
      `Celebra con quien más quieres ❤️\n\n` +
      `Responde con:\n` +
      `1️⃣ Quiero esta promoción 💑\n` +
      `2️⃣ Ver más promociones 💕`;

    await client.sendMessage(chat.id._serialized, mensaje);
    console.log(`📩 Promo enviada a: ${chat.name || chat.id.user}`);
    clientesConPromo.add(chat.id._serialized);

    await new Promise(r => setTimeout(r, 4000));
  }
}

// Muestra todas las promociones
function listarPromociones() {
  let texto = "💝 *Todas nuestras promociones de Amor y Amistad* 💝\n\n";
  negocio.promociones.forEach((p, i) => {
    texto += `${i + 1}. *${p.nombre}* 💖\n   ${p.descripcion}\n   💰 $${p.precio}\n\n`;
  });
  texto += "👉 Responde con el número de la promo que quieres disfrutar con alguien especial 💕";
  return texto;
}

// Responder con DeepSeek si cliente hace preguntas libres
async function responderConDeepSeek(pregunta) {
  try {
    const response = await axios.post(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        model: "deepseek/deepseek-chat-v3.1:free",
        messages: [
          {
            role: "system",
            content: "Eres un asesor de ventas en mood Amor y Amistad ❤️. Responde preguntas de clientes sobre promociones, usando el menú y promociones del negocio. Sé persuasivo, corto y alegre."
          },
          {
            role: "user",
            content: `Menú y promociones del negocio en JSON: ${JSON.stringify(negocio)}. 
            Cliente pregunta: ${pregunta}`
          }
        ]
      },
      {
        headers: {
          "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json"
        }
      }
    );

    return response.data.choices[0].message.content.trim();
  } catch (error) {
    console.error("❌ Error con DeepSeek:", error.response?.data || error.message);
    return "💝 Claro que sí, tenemos promos especiales para ti en este mes del Amor y la Amistad ❤️. Escríbenos y te contamos más 💌";
  }
}


// -------- RESPUESTAS A CLIENTES --------
client.on('message', async msg => {
  try {
    if (msg.fromMe) return;
    if (msg.from === 'status@broadcast') return;
    if (msg.from.endsWith('@g.us')) return;
    if (!msg.from.endsWith('@c.us')) return;

    const texto = msg.body.trim();

    // Caso: quiere la promoción enviada
    if (texto === "1" || texto.toLowerCase().includes("quiero")) {
      await msg.reply("💖 ¡Qué lindo! Gracias por celebrar el Amor y la Amistad con nosotros ❤️. Un asesor te contactará muy pronto 💌");
      await client.sendMessage(
        ADMIN_ID,
        `📢 Cliente interesado en la promo enviada 💘\nDe: ${msg.from}\nMensaje: "${msg.body}"`
      );
      clientesRespondidos.add(msg.from);
      return;
    }

    // Caso: quiere ver más promociones
    if (texto === "2" || texto.toLowerCase().includes("ver")) {
      const lista = listarPromociones();
      await msg.reply(lista);

      await client.sendMessage(
        ADMIN_ID,
        `📢 Cliente pidió ver más promociones 💝\nDe: ${msg.from}\nMensaje: "${msg.body}"`
      );
      clientesRespondidos.add(msg.from);
      return;
    }

    // Caso: selecciona una promo del listado
    const numero = parseInt(texto);
    if (!isNaN(numero) && numero > 0 && numero <= negocio.promociones.length) {
      const promo = negocio.promociones[numero - 1];
      await msg.reply(`✅ Escogiste la promo *${promo.nombre}* 💑\nUn asesor te contactará para que disfrutes esta ocasión especial ❤️`);

      await client.sendMessage(
        ADMIN_ID,
        `📢 Cliente seleccionó la promo: ${promo.nombre} 💘\nDe: ${msg.from}\nMensaje: "${msg.body}"`
      );
      clientesRespondidos.add(msg.from);
      return;
    }

    // Caso: cualquier otra pregunta -> DeepSeek responde
    if (!clientesRespondidos.has(msg.from)) {
      const respuesta = await responderConDeepSeek(texto);
      await msg.reply(respuesta);

      await client.sendMessage(
        ADMIN_ID,
        `📢 Cliente hizo una pregunta relacionada con promos 💘\nDe: ${msg.from}\nMensaje: "${msg.body}"\nRespuesta generada: "${respuesta}"`
      );

      clientesRespondidos.add(msg.from);
    }

  } catch (err) {
    console.error("❌ Error en listener de mensajes:", err.message);
  }
});
