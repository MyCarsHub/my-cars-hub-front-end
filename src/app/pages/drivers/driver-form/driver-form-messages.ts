type Messages = Readonly<Record<string, string>>;

/** O texto de cada erro do cadastro do motorista, por campo e por validador. */
export const DRIVER_FORM_MESSAGES = {
  name: { required: 'Informe o nome do motorista.' },
  rg: { required: 'Informe o RG.' },
  nationality: { maxlength: 'A nacionalidade deve ter no máximo 60 caracteres.' },
  email: { required: 'Informe o e-mail.', email: 'Informe um e-mail válido.' },
  phone: {
    required: 'Informe o telefone.',
    pattern: 'Informe um telefone válido (10 ou 11 dígitos).',
  },
  address: {
    cep: { required: 'Informe o CEP.', pattern: 'CEP inválido (00000-000).' },
    street: { required: 'Informe a rua.' },
    district: { required: 'Informe o bairro.' },
    city: { required: 'Informe a cidade.' },
    uf: { required: 'Selecione a UF.', pattern: 'Selecione a UF.' },
  } satisfies Record<string, Messages>,
  licenseNumber: {
    required: 'Informe o número da CNH.',
    pattern: 'A CNH deve ter 11 caracteres.',
  },
  licenseCategory: { required: 'Selecione a categoria.' },
  licenseExpiry: { required: 'Informe a data de vencimento.' },
  document: {
    required: 'Informe o CPF ou o CNPJ.',
    pattern: 'CPF: 11 dígitos. CNPJ: 14 dígitos.',
    cpfInvalid: 'CPF inválido.',
  },
  contactName: { required: 'Informe o nome completo do contato.' },
  relationship: { required: 'Informe o grau de parentesco.' },
} as const;
