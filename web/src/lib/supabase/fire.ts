/**
 * Dispara uma chamada ao Supabase sem esperar a resposta.
 * Atenção: no supabase-js, `rpc()`/`from()` só enviam o pedido quando alguém chama `.then`
 * (ou usa `await`). Um `void supabase.rpc(...)` sozinho NUNCA chega ao banco.
 */
export function fire(query: PromiseLike<unknown>) {
  query.then(undefined, () => {});
}
