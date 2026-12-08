import { describe, expect, it } from 'vitest';
import { recipientConfiguration, validNotificationSettings, type NotificationSettings } from './notifications';
const settings = (): NotificationSettings => ({
  email_enabled:false,internal_enabled:false,timezone:'America/Sao_Paulo',sender_email:null,
  schedules:{weekly_plan:{enabled:true,dow:1,time:'07:00'},followup_alert:{enabled:true,dow:3,time:'12:00'},weekly_summary:{enabled:true,dow:5,time:'17:00'}},
  recipients:{divisionals:['MT'],divisional_filial_ids:[],filial_ids:[],functions:[],user_ids:[],admin_consolidated:true},
  criteria:{mode:'both',performance_below:70,pending_min:1},
});
describe('configuração de notificações', () => {
  it('aceita as três agendas solicitadas com todos os disparos desligados', () => {
    const s=settings(); expect(validNotificationSettings(s)).toBe(true);
    expect(s.schedules.weekly_plan).toEqual({enabled:true,dow:1,time:'07:00'});
    expect(s.schedules.followup_alert).toEqual({enabled:true,dow:3,time:'12:00'});
    expect(s.schedules.weekly_summary).toEqual({enabled:true,dow:5,time:'17:00'});
    expect(s.email_enabled).toBe(false); expect(s.internal_enabled).toBe(false);
  });
  it('só inclui filiais da divisional selecionada e preserva os demais filtros', () => {
    const s=settings();s.recipients.filial_ids=['v'];s.recipients.functions=['televendas'];
    const r=recipientConfiguration(s,[{id:'v',nome:'Vila Rica'},{id:'m',nome:'Mineiros'},{id:'t',nome:'Tele Vendas'}]);
    expect(r.recipients.divisional_filial_ids).toEqual(['v']);
    expect(r.recipients.filial_ids).toEqual(['v']);expect(r.recipients.functions).toEqual(['televendas']);
  });
  it('não aceita percentuais fora de 0 a 100 nem horários inválidos', () => {
    const s=settings();s.criteria.performance_below=101;expect(validNotificationSettings(s)).toBe(false);
    s.criteria.performance_below=70;s.schedules.followup_alert.time='25:00';expect(validNotificationSettings(s)).toBe(false);
  });
});
