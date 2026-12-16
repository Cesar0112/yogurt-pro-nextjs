#!/usr/bin/env node
/**
 * Gestiona las cuentas de acceso de Yogurt Pro en data/usuarios.json.
 *
 * Uso:
 *   node scripts/gestionar-usuarios.mjs listar
 *   node scripts/gestionar-usuarios.mjs set <usuario> <rol> <nombre>
 *   node scripts/gestionar-usuarios.mjs remove <usuario>
 *
 * Roles válidos: admin, operador.
 * La contraseña se pide por teclado (o se lee de la variable YP_PASSWORD).
 * Las contraseñas se guardan como hash PBKDF2-SHA256, nunca en texto plano.
 */
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const ITERATIONS = 210000;
const ROLES = ['admin', 'operador'];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'data', 'usuarios.json');

function readFile() {
  if (!existsSync(FILE)) return { usuarios: [] };
  try {
    const parsed = JSON.parse(readFileSync(FILE, 'utf8'));
    return { usuarios: Array.isArray(parsed.usuarios) ? parsed.usuarios : [] };
  } catch {
    console.error('data/usuarios.json no es JSON válido. Revísalo antes de continuar.');
    process.exit(1);
  }
}

function writeFile(data) {
  mkdirSync(path.dirname(FILE), { recursive: true });
  writeFileSync(FILE, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
  return `pbkdf2$${ITERATIONS}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function askHidden(question) {
  if (!stdin.isTTY) {
    const rl = createInterface({ input: stdin, output: stdout });
    const answer = await rl.question(question);
    rl.close();
    return answer;
  }
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise((resolve) => {
    let value = '';
    const finish = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      stdout.write('\n');
      resolve(value);
    };
    const onData = (chunk) => {
      if (chunk === '\r' || chunk === '\n' || chunk === '\u0004') finish();
      else if (chunk === '\u0003') {
        stdout.write('\n');
        process.exit(1);
      } else if (chunk === '\u007f' || chunk === '\b') value = value.slice(0, -1);
      else if (chunk >= ' ') value += chunk;
    };
    stdin.on('data', onData);
  });
}

function normalize(value) {
  return String(value ?? '').trim().toLowerCase();
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const data = readFile();

  if (command === 'listar') {
    if (data.usuarios.length === 0) {
      console.log('No hay usuarios. Crea uno con: set <usuario> <rol> <nombre>');
      return;
    }
    console.table(
      data.usuarios.map((user) => ({
        usuario: user.usuario,
        nombre: user.nombre,
        rol: user.rol,
        activo: user.activo !== false,
      })),
    );
    return;
  }

  if (command === 'set') {
    const [usernameArg, roleArg, ...nameParts] = args;
    const username = normalize(usernameArg);
    const rol = normalize(roleArg);
    const nombre = nameParts.join(' ').trim() || username;
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      console.error('El usuario debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.');
      process.exit(1);
    }
    if (!ROLES.includes(rol)) {
      console.error(`Rol no válido. Usa: ${ROLES.join(', ')}.`);
      process.exit(1);
    }
    const password = process.env.YP_PASSWORD ?? (await askHidden(`Contraseña para ${username}: `));
    const confirm = process.env.YP_PASSWORD ?? (await askHidden('Repite la contraseña: '));
    if (password.length < 8) {
      console.error('La contraseña debe tener al menos 8 caracteres.');
      process.exit(1);
    }
    if (password !== confirm) {
      console.error('Las contraseñas no coinciden.');
      process.exit(1);
    }
    const now = new Date().toISOString();
    const existing = data.usuarios.find((user) => normalize(user.usuario) === username);
    if (existing) {
      existing.nombre = nombre;
      existing.rol = rol;
      existing.passwordHash = hashPassword(password);
      existing.activo = true;
      existing.updatedAt = now;
    } else {
      data.usuarios.push({
        usuario: username,
        nombre,
        rol,
        activo: true,
        passwordHash: hashPassword(password),
        createdAt: now,
        updatedAt: now,
      });
    }
    writeFile(data);
    console.log(`Usuario "${username}" (${rol}) guardado en data/usuarios.json.`);
    console.log('Publica los cambios (commit y push) para que Netlify los use.');
    return;
  }

  if (command === 'remove') {
    const username = normalize(args[0]);
    const before = data.usuarios.length;
    data.usuarios = data.usuarios.filter((user) => normalize(user.usuario) !== username);
    if (data.usuarios.length === before) {
      console.error(`No existe el usuario "${username}".`);
      process.exit(1);
    }
    writeFile(data);
    console.log(`Usuario "${username}" eliminado.`);
    return;
  }

  console.log(`Comandos:
  listar
  set <usuario> <rol> <nombre>     (roles: ${ROLES.join(', ')})
  remove <usuario>`);
}

await main();
