import { expect, it, vi } from "vitest";
import { createSaver, pendingFor, type Target } from "./saver.ts";

const target: Target = { campaignId: "c", placeId: "p" };

function setup() {
  const calls: { target: Target; visited: boolean; resolve: () => void; reject: (error: Error) => void }[] = [];
  const onFailed = vi.fn();
  const saver = createSaver({
    save: (to, visited) => new Promise((resolve, reject) => calls.push({ target: to, visited, resolve, reject })),
    canRetry: (error) => (error as Error).message !== "definitivo",
    onFailed,
  });
  const settle = () => new Promise((done) => setTimeout(done));
  return { saver, calls, onFailed, settle, shown: () => pendingFor(saver.pending(), target) };
}

it("muestra lo pedido hasta que se confirma", async () => {
  const { saver, calls, settle, shown, onFailed } = setup();
  saver.set(target, true);
  expect(shown()).toBe(true);
  calls[0]?.resolve();
  await settle();
  expect(shown()).toBeUndefined();
  expect(onFailed).not.toHaveBeenCalled();
});

it("con varios toques manda de a uno y queda el último", async () => {
  const { saver, calls, settle, shown } = setup();
  saver.set(target, true);
  saver.set(target, false);
  saver.set(target, true);
  saver.set(target, false);
  expect(calls).toHaveLength(1);
  calls[0]?.resolve();
  await settle();
  expect(calls.map((call) => call.visited)).toEqual([true, false]);
  expect(shown()).toBe(false);
  calls[1]?.resolve();
  await settle();
  expect(calls).toHaveLength(2);
  expect(shown()).toBeUndefined();
});

it("si falla, vuelve atrás y avisa una vez", async () => {
  const { saver, calls, settle, shown, onFailed } = setup();
  saver.set(target, true);
  const error = new Error("sin red");
  calls[0]?.reject(error);
  await settle();
  expect(shown()).toBeUndefined();
  expect(onFailed).toHaveBeenCalledExactlyOnceWith(target, true, error);
});

it("si falla algo que ya cambió, manda lo nuevo sin avisar", async () => {
  const { saver, calls, settle, onFailed } = setup();
  saver.set(target, true);
  saver.set(target, false);
  calls[0]?.reject(new Error("sin red"));
  await settle();
  expect(calls[1]?.visited).toBe(false);
  calls[1]?.resolve();
  await settle();
  expect(onFailed).not.toHaveBeenCalled();
});

it("junta lo que falló y lo reintenta todo", async () => {
  const { saver, calls, settle } = setup();
  const other = { ...target, placeId: "q" };
  saver.set(target, true);
  saver.set(other, false);
  calls.forEach((call) => call.reject(new Error("sin red")));
  await settle();
  expect(saver.failed()).toEqual([{ ...target, visited: true }, { ...other, visited: false }]);
  saver.retry();
  expect(saver.failed()).toEqual([]);
  expect(calls.slice(2).map((call) => [call.target.placeId, call.visited])).toEqual([["p", true], ["q", false]]);
});

it("no guarda para después lo que no tiene arreglo", async () => {
  const { saver, calls, settle, onFailed } = setup();
  saver.set(target, true);
  calls[0]?.reject(new Error("definitivo"));
  await settle();
  expect(saver.failed()).toEqual([]);
  expect(onFailed).toHaveBeenCalledOnce();
});

it("los lugares no se esperan entre sí", () => {
  const { saver, calls } = setup();
  saver.set(target, true);
  saver.set({ ...target, placeId: "q" }, true);
  saver.set({ ...target, campaignId: "d" }, true);
  expect(calls).toHaveLength(3);
});
