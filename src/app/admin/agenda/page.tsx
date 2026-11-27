import { createClient } from '@/lib/supabase/server';
import { agendar_visita } from '@/lib/agenda';
import { getCustomers } from '../crm/actions';
import { ArrowLeft, CalendarDays, LayoutGrid, List, ChevronLeft, ChevronRight, Clock, MapPin, Trash2, Calendar as CalendarIcon, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import AgendaForm from './AgendaForm';
import AgendaSearchBar from './AgendaSearchBar';
import { toSantiagoISO } from '@/lib/timezone';

function groupProductionOrdersForDeliveries(orders: any[]) {
    const grouped: Record<string, {
        pos_order_id: string | null;
        deadline: string;
        customer_name: string;
        customer_phone: string;
        customer_email: string;
        descriptions: string[];
        ids: string[];
    }> = {};

    orders.forEach(order => {
        const key = order.pos_order_id || `single-${order.id}`;
        const customer = Array.isArray(order.customers) ? order.customers[0] : order.customers;
        const name = customer?.full_name || 'Cliente';
        const phone = customer?.phone || '';
        const email = customer?.email || '';
        
        if (!grouped[key]) {
            grouped[key] = {
                pos_order_id: order.pos_order_id,
                deadline: order.deadline,
                customer_name: name,
                customer_phone: phone,
                customer_email: email,
                descriptions: [],
                ids: []
            };
        }
        if (order.description) {
            grouped[key].descriptions.push(order.description);
        }
        grouped[key].ids.push(order.id);
    });

    return Object.values(grouped);
}

export default async function AgendaPage({
    searchParams
}: {
    searchParams: Promise<{ date?: string, view?: string, search?: string }>
}) {
    const supabase = await createClient();
    const resolvedSearchParams = await searchParams;
    const customers = await getCustomers();
    
    // Configurar la fecha seleccionada o el día actual
    const today = new Date();
    const selectedDateStr = resolvedSearchParams.date || today.toISOString().split('T')[0];
    const selectedDate = new Date(`${selectedDateStr}T12:00:00`);
    
    // Vista seleccionada (por defecto 'month')
    const view = resolvedSearchParams.view || 'month';
    const search = resolvedSearchParams.search || '';

    // --- CÁLCULOS PARA AÑO ---
    const currentYear = selectedDate.getFullYear();

    // --- CÁLCULOS PARA MES ---
    const firstDayOfMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    const startGridMonth = new Date(firstDayOfMonth);
    const dayOfWeekMonth = startGridMonth.getDay(); // 0 = Dom, 1 = Lun
    const diffMonth = startGridMonth.getDate() - dayOfWeekMonth + (dayOfWeekMonth === 0 ? -6 : 1);
    startGridMonth.setDate(diffMonth);

    // --- CÁLCULOS PARA SEMANA ---
    const startGridWeek = new Date(selectedDate);
    const dayOfWeekWeek = startGridWeek.getDay();
    const diffWeek = startGridWeek.getDate() - dayOfWeekWeek + (dayOfWeekWeek === 0 ? -6 : 1);
    startGridWeek.setDate(diffWeek);

    // --- DETERMINAR RANGO DE FECHAS SEGÚN VISTA ---
    let startQuery, endQuery;
    
    const formatToTZ = (d: Date, endOfDay = false) => {
        const dateStr = d.toLocaleDateString('en-CA');
        return new Date(toSantiagoISO(dateStr, endOfDay ? '23:59:59' : '00:00:00'));
    };

    if (view === 'year') {
        startQuery = formatToTZ(new Date(currentYear, 0, 1));
        endQuery = formatToTZ(new Date(currentYear, 11, 31), true);
    } else if (view === 'month') {
        startQuery = formatToTZ(startGridMonth);
        const endGridMonth = new Date(startGridMonth);
        endGridMonth.setDate(endGridMonth.getDate() + 41);
        endQuery = formatToTZ(endGridMonth, true);
    } else if (view === 'week') {
        startQuery = formatToTZ(startGridWeek);
        const endGridWeek = new Date(startGridWeek);
        endGridWeek.setDate(endGridWeek.getDate() + 6);
        endQuery = formatToTZ(endGridWeek, true);
    } else {
        startQuery = new Date(toSantiagoISO(selectedDateStr, '00:00:00'));
        endQuery = new Date(toSantiagoISO(selectedDateStr, '23:59:59'));
    }

    let query = supabase
        .from('agendamientos')
        .select('*')
        .neq('estado', 'cancelado');

    if (search) {
        query = query.or(`nombre.ilike.%${search}%,apellido.ilike.%${search}%,correo.ilike.%${search}%`);
    } else {
        query = query.gte('fecha_hora', startQuery.toISOString())
                     .lte('fecha_hora', endQuery.toISOString());
    }

    const { data: eventos, error } = await query.order('fecha_hora', { ascending: true });

    // Fetch deliveries/deadlines from production_orders
    let pOrdersQuery = supabase
        .from('production_orders')
        .select('id, description, deadline, status, pos_order_id, customers(full_name, email, phone)')
        .not('status', 'in', '("delivered", "cancelled", "cancelado")')
        .not('deadline', 'is', null);

    if (search) {
        // Primero buscar si hay clientes que coincidan
        const { data: matchingCusts } = await supabase
            .from('customers')
            .select('id')
            .or(`full_name.ilike.%${search}%,email.ilike.%${search}%`);
        
        if (matchingCusts && matchingCusts.length > 0) {
            const custIds = matchingCusts.map(c => c.id);
            pOrdersQuery = pOrdersQuery.or(`description.ilike.%${search}%,pos_order_id.ilike.%${search}%,customer_id.in.(${custIds.join(',')})`);
        } else {
            pOrdersQuery = pOrdersQuery.or(`description.ilike.%${search}%,pos_order_id.ilike.%${search}%`);
        }
    } else {
        pOrdersQuery = pOrdersQuery.gte('deadline', startQuery.toISOString())
                                   .lte('deadline', endQuery.toISOString());
    }

    const { data: pOrders } = await pOrdersQuery;

    const groupedDeliveries = groupProductionOrdersForDeliveries(pOrders || []);

    const mappedDeliveries = groupedDeliveries.map(group => ({
        id: `delivery-${group.ids[0]}`,
        fecha_hora: group.deadline,
        nombre: group.customer_name,
        apellido: '',
        celular: group.customer_phone,
        correo: group.customer_email,
        tipo_evento: 'retiro_encargo',
        estado: 'confirmado',
        notas: `Retiro de: ${group.descriptions.join(', ') || 'Prenda'} (${group.pos_order_id || 'S/N'})`
    }));

    let mEvents: any[] = [];
    let bMilestonesQuery = supabase
        .from('bridal_milestones')
        .select('*, bridal_projects(customers(id, full_name, email, phone))')
        .neq('status', 'completed')
        .not('scheduled_date', 'is', null)
        .is('agenda_event_id', null);

    if (search) {
        const { data: custData } = await supabase
            .from('customers')
            .select('id')
            .or(`full_name.ilike.%${search}%,email.ilike.%${search}%`);
        
        if (custData && custData.length > 0) {
            const { data: projData } = await supabase
                .from('bridal_projects')
                .select('id')
                .in('customer_id', custData.map(c => c.id));
            if (projData && projData.length > 0) {
                bMilestonesQuery = bMilestonesQuery.in('project_id', projData.map(p => p.id));
            } else {
                bMilestonesQuery = bMilestonesQuery.eq('id', '00000000-0000-0000-0000-000000000000');
            }
        } else {
            bMilestonesQuery = bMilestonesQuery.eq('id', '00000000-0000-0000-0000-000000000000');
        }
    } else {
        bMilestonesQuery = bMilestonesQuery.gte('scheduled_date', startQuery.toISOString())
                                           .lte('scheduled_date', endQuery.toISOString());
    }

    const { data: bMilestonesData } = await bMilestonesQuery;

    if (bMilestonesData) {
        mEvents = bMilestonesData.map((m: any) => {
            const cust = Array.isArray(m.bridal_projects?.customers) ? m.bridal_projects.customers[0] : m.bridal_projects?.customers;
            return {
                id: `milestone-${m.id}`,
                fecha_hora: m.scheduled_date,
                nombre: cust?.full_name?.split(' ')[0] || 'Clienta',
                apellido: cust?.full_name?.split(' ').slice(1).join(' ') || '',
                celular: cust?.phone || '',
                correo: cust?.email || '',
                tipo_evento: 'cita_cliente',
                estado: 'confirmado',
                notas: `Prueba Alta Costura: ${m.title}`
            };
        });
    }

    const combinedEventos = [...(eventos || []), ...mappedDeliveries, ...mEvents];
    combinedEventos.sort((a, b) => new Date(a.fecha_hora).getTime() - new Date(b.fecha_hora).getTime());

    const dayOfWeek = selectedDate.getDay();
    
    // Fetch using Admin Client to bypass RLS for configuracion_horarios
    const { createClient: createSupabaseClient } = await import('@supabase/supabase-js');
    const supabaseAdmin = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: dbDayConfig, error: configError } = await supabaseAdmin
        .from('configuracion_horarios')
        .select('*')
        .eq('dia_semana', dayOfWeek)
        .maybeSingle(); // Usar maybeSingle para evitar error si no existe

    const defaultHorarios = [
        { dia_semana: 0, nombre: 'Domingo', activo: false, hora_inicio: '10:00:00', hora_fin: '14:00:00' },
        { dia_semana: 1, nombre: 'Lunes', activo: true, hora_inicio: '10:00:00', hora_fin: '18:00:00' },
        { dia_semana: 2, nombre: 'Martes', activo: true, hora_inicio: '10:00:00', hora_fin: '18:00:00' },
        { dia_semana: 3, nombre: 'Miércoles', activo: true, hora_inicio: '10:00:00', hora_fin: '18:00:00' },
        { dia_semana: 4, nombre: 'Jueves', activo: true, hora_inicio: '10:00:00', hora_fin: '18:00:00' },
        { dia_semana: 5, nombre: 'Viernes', activo: true, hora_inicio: '10:00:00', hora_fin: '18:00:00' },
        { dia_semana: 6, nombre: 'Sábado', activo: false, hora_inicio: '10:00:00', hora_fin: '14:00:00' },
    ];

    const currentDayConfig = dbDayConfig || defaultHorarios.find(h => h.dia_semana === dayOfWeek);

    // Server Actions
    async function addEventoManual(formData: FormData) {
        'use server';
        
        try {
            const supabaseServer = await createClient();
            
            const tipo = formData.get('tipo') as string;
            const horaStr = formData.get('hora') as string;
            const dateStr = formData.get('date') as string;
            const fechaHoraIso = toSantiagoISO(dateStr, horaStr);
            
            if (tipo === 'cliente') {
                const nombre = formData.get('nombre') as string;
                const apellido = formData.get('apellido') as string;
                const celular = formData.get('celular') as string || '';
                const correo = formData.get('correo') as string || '';
                const modalidad = (formData.get('modalidad') as 'taller' | 'domicilio') || 'taller';
                const direccion = (formData.get('direccion') as string) || '';
                const comuna = (formData.get('comuna') as string) || '';
                const rawNotas = formData.get('notas') as string || 'Cita General';

                let notasFinales = rawNotas;
                if (modalidad === 'domicilio') {
                    const loc = [direccion, comuna].filter(Boolean).join(', ') || 'Dirección por coordinar';
                    notasFinales = `[🏠 A DOMICILIO: ${loc}] ${rawNotas}`;
                } else {
                    notasFinales = `[🏢 EN ATELIER] ${rawNotas}`;
                }
                
                const { error: insertError } = await supabaseServer.from('agendamientos').insert([{
                    nombre,
                    apellido,
                    celular,
                    correo,
                    notas: notasFinales,
                    fecha_hora: fechaHoraIso,
                    origen: 'admin',
                    tipo_evento: 'cita_cliente',
                    estado: 'confirmado'
                }]);
                
                if (insertError) {
                    return { success: false, error: 'Error RLS Cliente: ' + insertError.message };
                }
                
                // 2. Enviar correo + WhatsApp al cliente y dueños (via lib/agenda)
                const { enviar_correo_confirmacion } = await import('@/lib/agenda');
                await enviar_correo_confirmacion(
                    nombre, 
                    apellido, 
                    celular, 
                    correo, 
                    fechaHoraIso, 
                    rawNotas,
                    modalidad,
                    direccion,
                    comuna
                );
            } else {
                const notas = formData.get('notas') as string;
                
                const { error } = await supabaseServer.from('agendamientos').insert([{
                    nombre: 'Tarea Interna',
                    apellido: '',
                    celular: 'N/A',
                    correo: 'interno@taller.cl',
                    fecha_hora: fechaHoraIso,
                    origen: 'admin',
                    tipo_evento: 'tarea_interna',
                    estado: 'confirmado',
                    notas: notas || 'Bloqueo manual'
                }]);

                if (error) {
                    return { success: false, error: 'Error RLS Tarea: ' + error.message };
                }
            }
            
            revalidatePath('/admin/agenda');
            return { success: true };
        } catch (e: any) {
            console.error('Exception in addEventoManual:', e);
            return { success: false, error: 'Excepción: ' + e.message };
        }
    }

    async function cancelarEvento(formData: FormData) {
        'use server';
        const supabase = await createClient();
        const id = formData.get('id') as string;
        
        await supabase.from('agendamientos').update({ estado: 'cancelado' }).eq('id', id);
        revalidatePath('/admin/agenda');
    }

    // --- NAVEGACIÓN ---
    const prevDay = new Date(selectedDate);
    prevDay.setDate(prevDay.getDate() - 1);
    const nextDay = new Date(selectedDate);
    nextDay.setDate(nextDay.getDate() + 1);

    const prevWeek = new Date(selectedDate);
    prevWeek.setDate(prevWeek.getDate() - 7);
    const nextWeek = new Date(selectedDate);
    nextWeek.setDate(nextWeek.getDate() + 7);

    const prevMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth() - 1, 1);
    const nextMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 1);

    const prevYear = new Date(selectedDate.getFullYear() - 1, 0, 1);
    const nextYear = new Date(selectedDate.getFullYear() + 1, 0, 1);

    // --- GENERAR ARREGLOS DE DÍAS Y MESES ---
    const monthDays = [];
    let iterMonth = new Date(startGridMonth);
    for (let i = 0; i < 42; i++) {
        monthDays.push(new Date(iterMonth));
        iterMonth.setDate(iterMonth.getDate() + 1);
    }

    const weekDays = [];
    let iterWeek = new Date(startGridWeek);
    for (let i = 0; i < 7; i++) {
        weekDays.push(new Date(iterWeek));
        iterWeek.setDate(iterWeek.getDate() + 1);
    }

    const yearMonths = Array.from({ length: 12 }, (_, i) => new Date(currentYear, i, 1));

    const mesNombre = selectedDate.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }).toUpperCase();
    const semanaRangoStr = `${weekDays[0].getDate()} ${weekDays[0].toLocaleDateString('es-CL', { month: 'short' })} - ${weekDays[6].getDate()} ${weekDays[6].toLocaleDateString('es-CL', { month: 'short', year: 'numeric' })}`;

    return (
        <div className="min-h-screen bg-gray-50 flex">
            {/* Sidebar */}
            <aside className="w-64 bg-white border-r border-gray-200 p-6 flex flex-col hidden md:flex">
                <div className="mb-10">
                    <h2 className="text-xl font-serif font-bold tracking-wider">ELENA ATELIER</h2>
                    <p className="text-xs text-gray-500 uppercase tracking-widest mt-1">Admin Panel</p>
                </div>
                <nav className="flex-1 space-y-2">
                    <Link href="/admin/agenda" className="flex items-center gap-3 px-4 py-3 rounded-xl bg-black text-white text-sm font-medium">
                        Agenda
                    </Link>
                    <Link href="/admin/horarios" className="flex items-center gap-3 px-4 py-3 rounded-xl text-gray-600 hover:bg-gray-50 hover:text-black transition-colors text-sm font-medium">
                        Horarios
                    </Link>
                </nav>
            </aside>

            {/* Main Content */}
            <main className="flex-1 p-4 md:p-8 w-full max-w-full overflow-hidden">
                <div className="max-w-6xl mx-auto w-full">
                    {/* Header */}
                    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 mb-8">
                        <div>
                            <Link href="/admin" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-black transition-colors mb-2 md:hidden">
                                <ArrowLeft className="w-3 h-3" />
                                Volver
                            </Link>
                            <h1 className="text-2xl font-serif">Agenda del Taller</h1>
                        </div>
                        
                        <div className="flex flex-col sm:flex-row gap-4 items-center">
                            <AgendaSearchBar view={view} selectedDateStr={selectedDateStr} initialSearch={search} />

                            <div className="flex bg-gray-100 p-1 rounded-lg overflow-x-auto w-full sm:w-auto">
                                <Link 
                                    href={`/admin/agenda?view=year&date=${selectedDateStr}`}
                                    className={`px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${view === 'year' ? 'bg-white shadow-sm text-black' : 'text-gray-500 hover:text-black'}`}
                                >
                                    <CalendarDays className="w-4 h-4" /> Anual
                                </Link>
                                <Link 
                                    href={`/admin/agenda?view=month&date=${selectedDateStr}`}
                                    className={`px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${view === 'month' ? 'bg-white shadow-sm text-black' : 'text-gray-500 hover:text-black'}`}
                                >
                                    <LayoutGrid className="w-4 h-4" /> Mensual
                                </Link>
                                <Link 
                                    href={`/admin/agenda?view=week&date=${selectedDateStr}`}
                                    className={`px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${view === 'week' ? 'bg-white shadow-sm text-black' : 'text-gray-500 hover:text-black'}`}
                                >
                                    <CalendarIcon className="w-4 h-4" /> Semanal
                                </Link>
                                <Link 
                                    href={`/admin/agenda?view=day&date=${selectedDateStr}`}
                                    className={`px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${view === 'day' ? 'bg-white shadow-sm text-black' : 'text-gray-500 hover:text-black'}`}
                                >
                                    <List className="w-4 h-4" /> Diaria
                                </Link>
                            </div>
                        </div>
                    </div>

                    {/* RESULTADOS DE BÚSQUEDA GLOBALES */}
                    {search && (
                        <div className="bg-white p-6 rounded-2xl shadow-sm border border-black mb-8 animate-in fade-in">
                            <div className="flex justify-between items-center mb-4">
                                <h2 className="font-serif text-lg flex items-center gap-2">
                                    <Search className="w-5 h-5 text-gray-500" /> Resultados globales para "{search}"
                                </h2>
                                <span className="text-xs bg-gray-100 px-2 py-1 rounded-full font-bold text-gray-600">{combinedEventos?.length} encontrados</span>
                            </div>
                            
                            {combinedEventos?.length === 0 ? (
                                <p className="text-gray-500 text-sm py-4">No se encontraron agendamientos con ese nombre o correo.</p>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {combinedEventos?.map(evento => (
                                        <div key={evento.id} className="p-4 bg-gray-50 rounded-xl border border-gray-100 flex flex-col justify-between">
                                            <div>
                                                <div className="flex items-center justify-between mb-2">
                                                        <span className={`px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded-sm ${evento.tipo_evento === 'tarea_interna' ? 'bg-gray-200 text-gray-600' : 'bg-black text-white'}`}>
                                                            {evento.tipo_evento === 'tarea_interna' ? 'Bloqueo Interno' : (evento.notas || 'Cita')}
                                                        </span>
                                                </div>
                                                <p className="font-bold text-sm">
                                                    {evento.tipo_evento === 'tarea_interna' ? evento.notas : `${evento.nombre} ${evento.apellido}`}
                                                </p>
                                                <p className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                                                    <Clock className="w-3 h-3" /> 
                                                    {new Date(evento.fecha_hora).toLocaleString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                                </p>
                                            </div>
                                            <Link href={`/admin/agenda?view=day&date=${new Date(evento.fecha_hora).toISOString().split('T')[0]}`} className="mt-4 text-xs font-bold text-center w-full py-2 bg-white border border-gray-200 rounded-lg hover:border-black hover:bg-black hover:text-white transition-colors">
                                                Ver en Agenda
                                            </Link>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* VISTA ANUAL */}
                    {view === 'year' && (
                        <>
                            <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between mb-8">
                                <Link href={`/admin/agenda?view=year&date=${prevYear.toISOString().split('T')[0]}`} className="p-2 border rounded-lg hover:bg-gray-50 text-gray-600">
                                    <ChevronLeft className="w-5 h-5" />
                                </Link>
                                <div className="flex items-center gap-2 font-medium text-lg">
                                    <CalendarDays className="w-5 h-5 text-gray-400" />
                                    AÑO {currentYear}
                                </div>
                                <Link href={`/admin/agenda?view=year&date=${nextYear.toISOString().split('T')[0]}`} className="p-2 border rounded-lg hover:bg-gray-50 text-gray-600">
                                    <ChevronRight className="w-5 h-5" />
                                </Link>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
                                {yearMonths.map((monthDate, idx) => {
                                    const monthIndex = monthDate.getMonth();
                                    const isCurrentMonth = monthIndex === today.getMonth() && currentYear === today.getFullYear();
                                    const monthName = monthDate.toLocaleDateString('es-CL', { month: 'long' });
                                    
                                    // Filtrar eventos de este mes
                                    const monthEvents = combinedEventos?.filter(e => {
                                        const eventDate = new Date(e.fecha_hora);
                                        return eventDate.getMonth() === monthIndex && eventDate.getFullYear() === currentYear;
                                    }) || [];

                                    const citasCount = monthEvents.filter(e => e.tipo_evento === 'cita_cliente').length;
                                    const bloqueosCount = monthEvents.filter(e => e.tipo_evento === 'tarea_interna').length;

                                    // Generar pequeña grilla (solo representativa o números)
                                    // Para simplificar, mostraremos un resumen del mes
                                    return (
                                        <Link 
                                            key={idx}
                                            href={`/admin/agenda?view=month&date=${monthDate.toISOString().split('T')[0]}`}
                                            className={`bg-white rounded-2xl p-6 shadow-sm border transition-all hover:shadow-md hover:border-brand-terracotta flex flex-col ${isCurrentMonth ? 'border-brand-charcoal' : 'border-gray-100'}`}
                                        >
                                            <div className="flex justify-between items-center mb-4">
                                                <h3 className={`font-serif text-xl capitalize ${isCurrentMonth ? 'text-brand-terracotta font-bold' : 'text-brand-charcoal'}`}>
                                                    {monthName}
                                                </h3>
                                            </div>
                                            
                                            <div className="flex-1 space-y-3">
                                                <div className="flex justify-between items-center bg-gray-50 p-2 rounded-lg">
                                                    <span className="text-xs text-gray-500 uppercase tracking-widest font-bold">Citas</span>
                                                    <span className="font-serif text-lg">{citasCount}</span>
                                                </div>
                                                <div className="flex justify-between items-center bg-gray-50 p-2 rounded-lg">
                                                    <span className="text-xs text-gray-500 uppercase tracking-widest font-bold">Bloqueos</span>
                                                    <span className="font-serif text-lg text-gray-400">{bloqueosCount}</span>
                                                </div>
                                            </div>

                                            <div className="mt-4 text-[10px] text-gray-400 text-center uppercase tracking-widest flex items-center justify-center gap-1 group-hover:text-brand-terracotta transition-colors">
                                                Ver Detalles <ChevronRight className="w-3 h-3" />
                                            </div>
                                        </Link>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {/* VISTA MENSUAL */}
                    {view === 'month' && (
                        <>
                            <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between mb-8">
                                <Link href={`/admin/agenda?view=month&date=${prevMonth.toISOString().split('T')[0]}`} className="p-2 border rounded-lg hover:bg-gray-50 text-gray-600">
                                    <ChevronLeft className="w-5 h-5" />
                                </Link>
                                <div className="flex items-center gap-2 font-medium text-lg">
                                    <CalendarIcon className="w-5 h-5 text-gray-400" />
                                    {mesNombre}
                                </div>
                                <Link href={`/admin/agenda?view=month&date=${nextMonth.toISOString().split('T')[0]}`} className="p-2 border rounded-lg hover:bg-gray-50 text-gray-600">
                                    <ChevronRight className="w-5 h-5" />
                                </Link>
                            </div>

                            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 w-full overflow-hidden">
                                <div className="min-w-0 md:min-w-[700px]">
                                    <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50">
                                        {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => (
                                            <div key={d} className="py-2 md:py-3 text-center text-[10px] md:text-xs font-bold text-gray-500 uppercase tracking-widest border-r border-gray-100 last:border-r-0">
                                                <span className="hidden md:inline">{d}</span>
                                                <span className="md:hidden">{d[0]}</span>
                                            </div>
                                        ))}
                                    </div>
                                <div className="grid grid-cols-7">
                                    {monthDays.map((day, idx) => {
                                        const isCurrentMonth = day.getMonth() === selectedDate.getMonth();
                                        const todayStr = today.toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
                                        const dateStr = day.toLocaleDateString('en-CA');
                                        const isToday = dateStr === todayStr;
                                        
                                        const dayEvents = combinedEventos?.filter(e => {
                                            const tzDateStr = new Date(e.fecha_hora).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
                                            return tzDateStr === dateStr;
                                        }) || [];
                                        
                                        return (
                                            <Link 
                                                key={idx}
                                                href={`/admin/agenda?view=day&date=${dateStr}`}
                                                className={`min-h-[70px] md:min-h-[120px] p-1.5 md:p-3 border-r border-b border-gray-100 hover:bg-gray-50 transition-colors flex flex-col justify-between ${isCurrentMonth ? 'bg-white' : 'bg-gray-50 text-gray-400'}`}
                                            >
                                                <div className="flex justify-between items-center md:items-start mb-1 md:mb-2">
                                                    <span className={`text-xs md:text-sm font-bold w-5 h-5 md:w-7 md:h-7 flex items-center justify-center rounded-full ${isToday ? 'bg-brand-charcoal text-white' : ''}`}>
                                                        {day.getDate()}
                                                    </span>
                                                    {dayEvents.length > 0 && (
                                                        <span className="text-[9px] md:text-[10px] bg-gray-100 text-gray-600 px-1 md:px-2 py-0.5 rounded-full font-bold">
                                                            {dayEvents.length}
                                                        </span>
                                                    )}
                                                </div>
                                                
                                                {/* Desktop events list */}
                                                <div className="hidden md:block flex-1 space-y-1 overflow-hidden">
                                                    {dayEvents.slice(0, 3).map((e) => {
                                                        const isDom = e.notas?.includes('[🏠 A DOMICILIO') || e.notas?.toLowerCase().includes('domicilio');
                                                        return (
                                                            <div key={e.id} className={`text-[10px] truncate px-1.5 py-0.5 rounded font-medium ${e.tipo_evento === 'tarea_interna' ? 'bg-gray-200 text-gray-700' : isDom ? 'bg-purple-100 text-purple-900 border border-purple-200' : 'bg-brand-sand text-brand-charcoal'}`}>
                                                                {new Date(e.fecha_hora).toLocaleTimeString('es-CL', {hour: '2-digit', minute:'2-digit', timeZone: 'America/Santiago'})} - {isDom ? `🚗 ${e.nombre}` : (e.tipo_evento === 'tarea_interna' ? 'Bloqueo' : e.nombre)}
                                                            </div>
                                                        );
                                                    })}
                                                    {dayEvents.length > 3 && (
                                                        <div className="text-[10px] text-gray-400 font-medium px-1">
                                                            +{dayEvents.length - 3} más
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Mobile indicator dots */}
                                                <div className="flex md:hidden flex-wrap gap-0.5 justify-center mt-1">
                                                    {dayEvents.slice(0, 3).map((e) => {
                                                        const isDom = e.notas?.includes('[🏠 A DOMICILIO') || e.notas?.toLowerCase().includes('domicilio');
                                                        return (
                                                            <span 
                                                                key={e.id} 
                                                                className={`w-1.5 h-1.5 rounded-full ${
                                                                    e.tipo_evento === 'tarea_interna' ? 'bg-gray-400' : isDom ? 'bg-purple-600' : 'bg-black'
                                                                }`} 
                                                            />
                                                        );
                                                    })}
                                                    {dayEvents.length > 3 && (
                                                        <span className="text-[8px] text-gray-400 leading-none">+</span>
                                                    )}
                                                </div>
                                            </Link>
                                        );
                                    })}
                                    </div>
                                </div>
                            </div>
                        </>
                    )}

                    {/* VISTA SEMANAL */}
                    {view === 'week' && (
                        <>
                            <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between mb-8">
                                <Link href={`/admin/agenda?view=week&date=${prevWeek.toISOString().split('T')[0]}`} className="p-2 border rounded-lg hover:bg-gray-50 text-gray-600">
                                    <ChevronLeft className="w-5 h-5" />
                                </Link>
                                <div className="flex items-center gap-2 font-medium text-lg">
                                    <CalendarIcon className="w-5 h-5 text-gray-400" />
                                    Semana: {semanaRangoStr}
                                </div>
                                <Link href={`/admin/agenda?view=week&date=${nextWeek.toISOString().split('T')[0]}`} className="p-2 border rounded-lg hover:bg-gray-50 text-gray-600">
                                    <ChevronRight className="w-5 h-5" />
                                </Link>
                            </div>

                            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col md:flex-row">
                                {weekDays.map((day, idx) => {
                                    const todayStr = today.toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
                                    const dateStr = day.toLocaleDateString('en-CA');
                                    const isToday = dateStr === todayStr;
                                    const dayName = day.toLocaleDateString('es-CL', { weekday: 'short' });
                                    
                                    const dayEvents = combinedEventos?.filter(e => {
                                        const tzDateStr = new Date(e.fecha_hora).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
                                        return tzDateStr === dateStr;
                                    }) || [];

                                    return (
                                        <div key={idx} className="flex-1 border-b md:border-b-0 md:border-r border-gray-100 last:border-0 md:min-h-[500px]">
                                            <div className="p-3 text-center border-b border-gray-100 bg-gray-50 flex flex-row md:flex-col justify-between md:justify-center items-center">
                                                <p className="text-[10px] uppercase tracking-widest text-gray-500 font-bold md:mb-1">{dayName}</p>
                                                <p className={`text-lg font-serif ${isToday ? 'text-brand-terracotta' : 'text-brand-charcoal'}`}>{day.getDate()}</p>
                                            </div>
                                            <div className="p-2 space-y-2 h-auto md:h-[450px] overflow-y-visible md:overflow-y-auto">
                                                {/* Enlace para ir a la vista diaria */}
                                                <Link href={`/admin/agenda?view=day&date=${dateStr}`} className="block text-center text-[10px] text-gray-400 hover:text-black mb-3 pb-2 border-b border-gray-50 transition-colors">
                                                    Añadir/Detalle +
                                                </Link>
                                                
                                                {dayEvents.map((e) => {
                                                    const isDom = e.notas?.includes('[🏠 A DOMICILIO') || e.notas?.toLowerCase().includes('domicilio');
                                                    return (
                                                        <div key={e.id} className={`p-2 rounded-lg text-xs border ${e.tipo_evento === 'tarea_interna' ? 'bg-gray-50 border-gray-200' : isDom ? 'bg-purple-50 border-purple-200 text-purple-950 shadow-sm' : 'bg-brand-sand/30 border-brand-sand text-brand-charcoal'}`}>
                                                            <div className="font-bold mb-1 flex items-center justify-between">
                                                                <span>{new Date(e.fecha_hora).toLocaleTimeString('es-CL', {hour: '2-digit', minute:'2-digit', timeZone: 'America/Santiago'})}</span>
                                                                {isDom && <span className="text-[9px] bg-purple-700 text-white px-1.5 py-0.5 rounded-full font-bold">🏠 DOM</span>}
                                                            </div>
                                                            <div className="truncate font-medium">
                                                                {e.tipo_evento === 'tarea_interna' ? e.notas : `${e.nombre} ${e.apellido}`}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {/* VISTA DIARIA */}
                    {view === 'day' && (
                        <>
                            <div className="bg-white p-3 md:p-4 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between mb-8 gap-2">
                                <Link href={`/admin/agenda?view=day&date=${prevDay.toISOString().split('T')[0]}`} className="p-2 md:px-4 md:py-2 border rounded-lg hover:bg-gray-50 text-xs md:text-sm flex items-center gap-1 shrink-0">
                                    <ChevronLeft className="w-4 h-4" />
                                    <span className="hidden sm:inline">Anterior</span>
                                </Link>
                                <div className="flex items-center gap-1.5 md:gap-2 font-medium text-xs md:text-sm text-center">
                                    <CalendarIcon className="w-4 h-4 text-gray-400 shrink-0 hidden sm:block" />
                                    <span className="uppercase tracking-wide font-semibold block truncate sm:hidden">
                                        {selectedDate.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })}
                                    </span>
                                    <span className="uppercase tracking-wide font-semibold hidden sm:block">
                                        {selectedDate.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}
                                    </span>
                                </div>
                                <Link href={`/admin/agenda?view=day&date=${nextDay.toISOString().split('T')[0]}`} className="p-2 md:px-4 md:py-2 border rounded-lg hover:bg-gray-50 text-xs md:text-sm flex items-center gap-1 shrink-0">
                                    <span className="hidden sm:inline">Siguiente</span>
                                    <ChevronRight className="w-4 h-4" />
                                </Link>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                                {/* Eventos del Día */}
                                <div className="lg:col-span-2 space-y-4">
                                    <h2 className="font-serif text-lg mb-4">Citas y Tareas ({combinedEventos?.length || 0})</h2>
                                    
                                    {combinedEventos?.length === 0 ? (
                                        <div className="text-center py-12 bg-white rounded-2xl border border-gray-100 border-dashed">
                                            <CalendarIcon className="w-8 h-8 mx-auto text-gray-300 mb-2" />
                                            <p className="text-gray-500 text-sm">No hay eventos para este día.</p>
                                        </div>
                                    ) : (
                                        combinedEventos?.map((evento) => {
                                            const isDom = evento.notas?.includes('[🏠 A DOMICILIO') || evento.notas?.toLowerCase().includes('domicilio');
                                            let direccionDom = '';
                                            let detalleLimpio = evento.notas || '';
                                            if (isDom && evento.notas) {
                                                const match = evento.notas.match(/\[🏠 A DOMICILIO:\s*([^\]]+)\]/i);
                                                if (match) {
                                                    direccionDom = match[1].trim();
                                                    detalleLimpio = evento.notas.replace(/\[🏠 A DOMICILIO:\s*[^\]]+\]/i, '').trim();
                                                }
                                            } else if (evento.notas?.includes('[🏢 EN ATELIER]')) {
                                                detalleLimpio = evento.notas.replace('[🏢 EN ATELIER]', '').trim();
                                            }

                                            return (
                                                <div key={evento.id} className={`p-4 rounded-xl border flex flex-row items-start gap-3 sm:gap-4 ${evento.tipo_evento === 'tarea_interna' ? 'bg-gray-50 border-gray-200' : evento.tipo_evento === 'retiro_encargo' ? 'bg-blue-50 border-blue-200 shadow-sm' : isDom ? 'bg-purple-50/50 border-purple-200 shadow-sm' : 'bg-white border-gray-200 shadow-sm'}`}>
                                                    <div className={`flex flex-col items-center justify-center p-2 sm:p-3 rounded-lg sm:min-w-[80px] w-[65px] sm:w-auto shrink-0 ${isDom ? 'bg-purple-100 text-purple-900' : 'bg-gray-100'}`}>
                                                        <Clock className="w-3.5 h-3.5 mb-1" />
                                                        <span className="font-bold text-[11px] sm:text-sm text-center">
                                                            {new Date(evento.fecha_hora).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}
                                                        </span>
                                                    </div>
                                                    <div className="flex-1 w-full min-w-0">
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex flex-wrap items-center gap-1.5 mb-2">
                                                                    {evento.tipo_evento === 'tarea_interna' ? (
                                                                        <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full bg-gray-200 text-gray-700">
                                                                            Bloqueo
                                                                        </span>
                                                                    ) : evento.tipo_evento === 'retiro_encargo' ? (
                                                                        <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full bg-blue-600 text-white">
                                                                            Retiro de Prenda
                                                                        </span>
                                                                    ) : isDom ? (
                                                                        <>
                                                                            <span className="text-[10px] uppercase tracking-wider font-bold px-2.5 py-1 rounded-full bg-purple-700 text-white flex items-center gap-1 shadow-sm">
                                                                                🚗 A Domicilio ($10.000)
                                                                            </span>
                                                                            {detalleLimpio && (
                                                                                <span className="text-[10px] bg-purple-100 text-purple-900 px-2 py-0.5 rounded font-medium">
                                                                                    {detalleLimpio}
                                                                                </span>
                                                                            )}
                                                                        </>
                                                                    ) : (
                                                                        <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full bg-black text-white">
                                                                            🏢 En Atelier {detalleLimpio ? `(${detalleLimpio})` : ''}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <h3 className="font-bold text-lg">
                                                                    {evento.tipo_evento === 'tarea_interna' ? evento.notas : `${evento.nombre} ${evento.apellido}`}
                                                                </h3>
                                                                {evento.tipo_evento === 'cita_cliente' && (
                                                                    <div className="text-sm text-gray-600 mt-1 space-y-1">
                                                                        <p>📱 {evento.celular}</p>
                                                                        <p>✉️ {evento.correo}</p>
                                                                        {isDom && direccionDom && (
                                                                            <div className="mt-2 text-xs bg-purple-50 text-purple-950 p-2.5 rounded-lg border border-purple-200 flex flex-wrap items-center justify-between gap-2">
                                                                                <div className="flex items-center gap-1.5 font-medium">
                                                                                    <MapPin className="w-4 h-4 text-purple-600 shrink-0" />
                                                                                    <span>{direccionDom}</span>
                                                                                </div>
                                                                                <a 
                                                                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccionDom + ' Chile')}`}
                                                                                    target="_blank" 
                                                                                    rel="noopener noreferrer"
                                                                                    className="text-[10px] uppercase tracking-wider font-bold bg-white text-purple-700 border border-purple-300 px-2.5 py-1 rounded-md hover:bg-purple-100 transition-colors shrink-0"
                                                                                >
                                                                                    🗺️ Waze / Maps
                                                                                </a>
                                                                            </div>
                                                                        )}
                                                                        {evento.utm_source && (
                                                                            <div className="mt-2 flex items-center gap-1">
                                                                                <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded">
                                                                                    🏷️ {evento.utm_source}
                                                                                </span>
                                                                                {evento.utm_campaign && (
                                                                                    <span className="inline-flex items-center gap-1 bg-gray-100 text-gray-600 text-[10px] font-bold px-2 py-0.5 rounded">
                                                                                        {evento.utm_campaign}
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                                {evento.tipo_evento === 'retiro_encargo' && evento.notas && (
                                                                    <div className="text-sm text-blue-700 mt-1 italic">
                                                                        {evento.notas}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <form action={cancelarEvento}>
                                                                <input type="hidden" name="id" value={evento.id} />
                                                                <button type="submit" className="text-red-500 hover:text-red-700 p-2" title="Cancelar Evento">
                                                                    <Trash2 className="w-4 h-4" />
                                                                </button>
                                                            </form>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>

                                {/* Bloqueador / Agendador Rápido */}
                                <div className="lg:col-span-1">
                                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 sticky top-8">
                                        <h2 className="font-serif text-lg mb-4">Agendamiento Manual</h2>
                                        <p className="text-sm text-gray-500 mb-6">Agenda clientes para notificarles por correo o bloquea tu tiempo con tareas internas.</p>
                                        
                                        <AgendaForm 
                                            selectedDateStr={selectedDateStr} 
                                            addEventoManual={addEventoManual}
                                            customers={customers || []}
                                            currentDayConfig={currentDayConfig}
                                        />
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </main>
        </div>
    );
}
