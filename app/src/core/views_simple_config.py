# Funciones de configuración simplificadas que redirigen a pos_retail
from django.shortcuts import redirect
from django.http import HttpResponseRedirect
from django.urls import reverse
from django.contrib.auth.decorators import login_required
from .decorators import staff_only_notice

def _redirect_to_pos():
    """Función auxiliar para redirigir a pos_retail cuando los templates de config fueron eliminados"""
    return HttpResponseRedirect(reverse('core:pos_retail'))

# ===== Tipos de contribuyente =====
@staff_only_notice
def tipos_contribuyente_list(request):
    return _redirect_to_pos()

@staff_only_notice 
def tipos_contribuyente_create(request):
    return _redirect_to_pos()

@staff_only_notice
def tipos_contribuyente_update(request, pk):
    return _redirect_to_pos()

@staff_only_notice
def tipos_contribuyente_delete(request, pk):
    return _redirect_to_pos()

# ===== Configuración pagos - Bancos =====
@require_GET
@login_required
def config_bancos_list(request):
    return _redirect_to_pos()

@login_required
def config_bancos_export(request):
    return _redirect_to_pos()

@login_required
def config_bancos_import(request):
    return _redirect_to_pos()

@login_required
def config_banco_form(request, pk=None):
    return _redirect_to_pos()

@login_required
def config_banco_toggle(request, pk):
    return _redirect_to_pos()

@login_required
def config_banco_delete(request, pk):
    return _redirect_to_pos()

# ===== Métodos de pago =====
@require_GET
@login_required
def config_metodos_list(request):
    return _redirect_to_pos()

@login_required
def config_metodos_export(request):
    return _redirect_to_pos()

@login_required
def config_metodos_import(request):
    return _redirect_to_pos()

@login_required
def config_metodo_form(request, pk=None):
    return _redirect_to_pos()

@login_required
def config_metodo_toggle(request, pk):
    return _redirect_to_pos()

@login_required
def config_metodo_delete(request, pk):
    return _redirect_to_pos()

# ===== Adquirentes =====
@require_GET
@login_required
def config_acquirers_list(request):
    return _redirect_to_pos()

@login_required
def config_acquirer_form(request, pk=None):
    return _redirect_to_pos()

@login_required
def config_acquirer_toggle(request, pk):
    return _redirect_to_pos()

@login_required
def config_acquirer_delete(request, pk):
    return _redirect_to_pos()

# ===== Tarjetas =====
@require_GET
@login_required
def config_cards_list(request):
    return _redirect_to_pos()

@login_required
def config_card_form(request, pk=None):
    return _redirect_to_pos()

@login_required
def config_card_toggle(request, pk):
    return _redirect_to_pos()

@login_required
def config_card_delete(request, pk):
    return _redirect_to_pos()

# ===== Descuentos =====
@require_GET
@login_required
def config_discounts_list(request):
    return _redirect_to_pos()

@login_required
def config_discount_form(request, pk=None):
    return _redirect_to_pos()

@login_required
def config_discount_toggle(request, pk):
    return _redirect_to_pos()

@login_required
def config_discount_delete(request, pk):
    return _redirect_to_pos()

# ===== Planes =====
@require_GET
@login_required
def config_plans_list(request):
    return _redirect_to_pos()

@login_required
def config_plan_form(request, pk=None):
    return _redirect_to_pos()

@login_required
def config_plan_toggle(request, pk):
    return _redirect_to_pos()

@login_required
def config_plan_delete(request, pk):
    return _redirect_to_pos()

@login_required
def config_plan_rates(request, plan_id):
    return _redirect_to_pos()

@login_required
def config_plan_rate_form(request, plan_id, rate_id=None):
    return _redirect_to_pos()

@login_required
def config_plan_rate_delete(request, plan_id, rate_id):
    return _redirect_to_pos()