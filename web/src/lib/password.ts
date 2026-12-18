// Regra de senha (RN00.1): 8+ caracteres, 1 maiúscula, 1 caractere especial.
export const PASSWORD_RULES = [
  { id: "len", label: "8 caracteres ou mais", test: (s: string) => s.length >= 8 },
  { id: "upper", label: "uma letra maiúscula", test: (s: string) => /[A-ZÀ-Ý]/.test(s) },
  { id: "special", label: "um caractere especial", test: (s: string) => /[^A-Za-zÀ-ÿ0-9\s]/.test(s) },
] as const;

export const isValidPassword = (s: string) => PASSWORD_RULES.every((r) => r.test(s));
