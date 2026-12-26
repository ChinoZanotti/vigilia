import { expect, it, vi } from "vitest";
import { applyMark, createSaver, isSaved, pendingFor, type Mark, type Target } from "./saver.ts";

const target: Target = { campaignId: "c", placeId: "p" };

function setup() {
  const calls: { target: Target; mark: Mark; resolve: () => void; reject: (error: Error) => void }[] = [];
  const onFailed = vi.fn();
  const saver = createSaver({
    save: (to, mark) => new Promise((resolve, reject) => calls.push({ target: to, mark, resolve, reject })),
    canRetry: (error) => (error as Error).message !== "definitivo",
    isUncertain: (error) => (error as Error).message === "sin red",
    onFailed,
  });
  const settle = () => new Promise((done) => setTimeout(done));
  return { saver, calls, onFailed, settle, shown: () => pendingFor(saver.pending(), target) };
}

it("muestra lo pedido hasta que se confirma", async () => {
  const { saver, calls, settle, shown, onFailed } = setup();
  saver.set(target, "visited");
  expect(shown()).toBe("visited");
  calls[0]?.resolve();
  await settle();
  expect(shown()).toBeUndefined();
  expect(onFailed).not.toHaveBeenCalled();
});

it("con varios toques manda de a uno y queda el último", async () => {
  const { saver, calls, settle, shown } = setup();
  saver.set(target, "visited");
  saver.set(target, "unvisited");
  saver.set(target, "visited");
  saver.set(target, "unvisited");
  expect(calls).toHaveLength(1);
  calls[0]?.resolve();
  await settle();
  expect(calls.map((call) => call.mark)).toEqual(["visited", "unvisited"]);
  expect(shown()).toBe("unvisited");
  calls[1]?.resolve();
  await settle();
  expect(calls).toHaveLength(2);
  expect(shown()).toBeUndefined();
});

it("si falla, vuelve atrás y avisa una vez", async () => {
  const { saver, calls, settle, shown, onFailed } = setup();
  saver.set(target, "visited");
  const error = new Error("sin red");
  calls[0]?.reject(error);
  await settle();
  expect(shown()).toBeUndefined();
  expect(onFailed).toHaveBeenCalledExactlyOnceWith(target, "visited", error, true);
});

it("si falla algo que ya cambió, manda lo nuevo sin avisar", async () => {
  const { saver, calls, settle, onFailed } = setup();
  saver.set(target, "visited");
  saver.set(target, "unvisited");
  calls[0]?.reject(new Error("sin red"));
  await settle();
  expect(calls[1]?.mark).toBe("unvisited");
  calls[1]?.resolve();
  await settle();
  expect(onFailed).not.toHaveBeenCalled();
});

it("junta lo que falló y lo reintenta todo", async () => {
  const { saver, calls, settle } = setup();
  const other = { ...target, placeId: "q" };
  saver.set(target, "visited");
  saver.set(other, "unvisited");
  calls.forEach((call) => call.reject(new Error("sin red")));
  await settle();
  expect(saver.failed()).toEqual([{ ...target, mark: "visited" }, { ...other, mark: "unvisited" }]);
  saver.retry();
  expect(saver.failed()).toEqual([]);
  expect(calls.slice(2).map((call) => [call.target.placeId, call.mark])).toEqual([["p", "visited"], ["q", "unvisited"]]);
});

it("no guarda para después lo que no tiene arreglo", async () => {
  const { saver, calls, settle, onFailed } = setup();
  saver.set(target, "visited");
  calls[0]?.reject(new Error("definitivo"));
  await settle();
  expect(saver.failed()).toEqual([]);
  expect(onFailed).toHaveBeenCalledOnce();
});

it("los lugares no se esperan entre sí", () => {
  const { saver, calls } = setup();
  saver.set(target, "visited");
  saver.set({ ...target, placeId: "q" }, "visited");
  saver.set({ ...target, campaignId: "d" }, "visited");
  expect(calls).toHaveLength(3);
});

it("aplica cada marca sobre lo que había", () => {
  const done = { visited: true, done: true };
  expect(applyMark(undefined, "visited")).toEqual({ visited: true, done: false });
  expect(applyMark(done, "visited")).toEqual(done);
  expect(applyMark(done, "reopened")).toEqual({ visited: true, done: false });
  expect(applyMark(done, "unvisited")).toEqual({ visited: false, done: false });
  expect(applyMark(undefined, "done")).toEqual(done);
});

it("recuerda que un pedido anterior pudo haberse guardado", async () => {
  const { saver, calls, settle, onFailed } = setup();
  saver.set(target, "done");
  saver.set(target, "reopened");
  calls[0]?.reject(new Error("sin red"));
  await settle();
  const limit = new Error("muchos pedidos");
  calls[1]?.reject(limit);
  await settle();
  expect(onFailed).toHaveBeenCalledExactlyOnceWith(target, "reopened", limit, true);

  // Uno que se confirma despeja la duda.
  saver.set(target, "done");
  saver.set(target, "reopened");
  saver.set(target, "done");
  calls[2]?.resolve();
  await settle();
  expect(calls).toHaveLength(3);
  saver.set(target, "reopened");
  calls[3]?.reject(limit);
  await settle();
  expect(onFailed).toHaveBeenLastCalledWith(target, "reopened", limit, false);
});

it("lo que falló pero al releer está guardado no se vuelve a mandar", async () => {
  const { saver, calls, settle } = setup();
  saver.set(target, "done");
  saver.set({ ...target, placeId: "q" }, "visited");
  calls.forEach((call) => call.reject(new Error("sin red")));
  await settle();
  saver.forget(({ placeId, mark }) => isSaved(placeId === "p" ? { visited: true, done: true } : undefined, mark));
  expect(saver.failed().map(({ placeId }) => placeId)).toEqual(["q"]);
  saver.retry();
  expect(calls.slice(2).map((call) => call.target.placeId)).toEqual(["q"]);
});

it("reconoce si lo guardado es lo pedido", () => {
  expect(isSaved(undefined, "unvisited")).toBe(true);
  expect(isSaved(undefined, "visited")).toBe(false);
  expect(isSaved({ visited: true, done: true }, "visited")).toBe(true);
  expect(isSaved({ visited: true, done: true }, "reopened")).toBe(false);
  expect(isSaved({ visited: true, done: false }, "done")).toBe(false);
});
