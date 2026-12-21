/** Sai do NinBI para o endereço de retorno do aplicativo (isolado para os testes). */
export function leaveApp(url: string): void {
  window.location.assign(url)
}
