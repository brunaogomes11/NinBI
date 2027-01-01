/** O endereço aberto e a saída para outro. Ficam aqui para os testes poderem trocá-los. */
export const address = {
  host: (): string => window.location.host,
  origin: (): string => window.location.origin,
  open: (url: string): void => window.location.assign(url),
  replace: (url: string): void => window.location.replace(url),
}
