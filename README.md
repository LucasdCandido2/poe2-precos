# poe2-precos

Preços de mercado do Path of Exile 2 num JSON por liga, atualizados de hora em hora a partir do [poe.ninja](https://poe.ninja/poe2/economy).

Os arquivos ficam no ramo [`precos`](../../tree/precos): `indice.json` diz qual arquivo é o de cada liga. Todos os preços estão em Exalted Orb.

Se a coleta falhar, os arquivos anteriores continuam no ar; confira o campo `quando`.

O `mercado-<liga>.json` resume o câmbio oficial do jogo (`https://web.poecdn.com/api/currency-exchange/poe2/<hora unix>`, público, sem login) por dia, nos últimos 14 dias: em cada dia, os exalted e divine trocados entre si, os exalted e chaos, e por item o valor trocado em exalted e as unidades. Divine e chaos viram exalted pela taxa da mesma hora; os nomes vêm do [RePoE](https://repoe-fork.github.io/poe2/). O campo `ate` é a última hora somada (unix). Se a coleta do câmbio falhar, o arquivo anterior continua no ar. O de uma liga que o poe.ninja não lista mais sai do ramo depois de 14 dias sem dado novo.

Projeto pessoal, sem afiliação com o poe.ninja nem com a Grinding Gear Games.
