import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const eventJs = fs.readFileSync(path.join(testDir, '..', 'javascript', 'event.js'), 'utf8');

function createEventContext(response) {
    const spoken = [];
    const context = {
        Headers,
        crypto: crypto.webcrypto,
        fetch: async () => response,
        localStorage: { getItem: () => null, setItem() {} },
        document: {
            addEventListener() {},
            getElementById: () => ({ textContent: '', className: '' })
        },
        window: {
            location: { protocol: 'http:' },
            speechSynthesis: {
                getVoices: () => [{ lang: 'pt-BR', name: 'Português' }],
                cancel() {},
                speak: (utterance) => spoken.push(utterance)
            }
        },
        SpeechSynthesisUtterance: class {
            constructor(text) { this.text = text; }
        },
        setTimeout() {},
        console: { error() {}, warn() {} }
    };
    vm.createContext(context);
    vm.runInContext(eventJs, context);
    return { context, spoken };
}

function conflictResponse(payload) {
    return {
        ok: false,
        status: 409,
        headers: { get: () => null },
        json: async () => payload
    };
}

test('fala somente o título do alerta de disponibilidade futura na saída', async () => {
    const { context, spoken } = createEventContext(conflictResponse({
        code: 'FUTURE_AVAILABILITY_WARNING',
        requiresConfirmation: true,
        message: 'Descrição detalhada que não deve ser falada.',
        warning: { eventName: 'Evento futuro' }
    }));

    await context.process('saida', 'ABC123');

    assert.equal(spoken.length, 1);
    assert.equal(spoken[0].text, 'Deu um problema: Atenção: disponibilidade futura');
    assert.equal(spoken[0].lang, 'pt-BR');
});

test('fala o título genérico para outros conflitos de saída sem ler a explicação', async () => {
    const { context, spoken } = createEventContext(conflictResponse({
        message: 'Este equipamento já possui saída pendente neste evento. Atualize a tela.'
    }));

    await context.process('saida', 'ABC123');

    assert.equal(spoken.length, 1);
    assert.equal(spoken[0].text, 'Deu um problema: Conflito na saída do equipamento');
});

test('não anuncia conflito de saída durante uma entrada', async () => {
    const { context, spoken } = createEventContext(conflictResponse({
        message: 'Este equipamento não possui saída pendente.'
    }));

    await context.process('entrada', 'ABC123');

    assert.equal(spoken.length, 0);
});
